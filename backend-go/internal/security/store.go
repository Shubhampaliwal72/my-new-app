package security

import (
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

type Contact struct {
	DeviceID     string `json:"deviceId"`
	PublicKey    string `json:"publicKey"`
	Fingerprint  string `json:"fingerprint"`
	Name         string `json:"name"`
	Conversation string `json:"conversation"`
	Address      string `json:"address"`
	Revoked      bool   `json:"revoked"`
	Verification string `json:"verification"`
	PairingID    string `json:"pairingId,omitempty"`
	ApprovedAt   int64  `json:"approvedAt,omitempty"`
}
type trustFile struct {
	Version  int                `json:"version"`
	DeviceID string             `json:"deviceId"`
	Contacts map[string]Contact `json:"contacts"`
}

func (m *Manager) load() error {
	info, statErr := os.Lstat(m.path)
	if statErr != nil && !os.IsNotExist(statErr) {
		return statErr
	}
	if statErr == nil && !info.Mode().IsRegular() {
		return fmt.Errorf("device trust must be a regular file")
	}
	data, err := os.ReadFile(m.path)
	if os.IsNotExist(err) {
		// The public identity marker survives a missing encrypted-key file; never
		// silently regenerate a different device and keep previous contacts.
		return m.saveLocked()
	}
	if err != nil {
		return err
	}
	var file trustFile
	if json.Unmarshal(data, &file) != nil || (file.Version != 1 && file.Version != 2) || file.DeviceID != m.Identity.ID || file.Contacts == nil {
		return fmt.Errorf("device identity or trust store is damaged; restore its original files")
	}
	seen := make(map[string]bool)
	for id, contact := range file.Contacts {
		key, err := base64.StdEncoding.DecodeString(contact.PublicKey)
		validLink := validAddress(contact.Conversation) || contact.Conversation == "" && (contact.Revoked || file.Version == 2 && contact.Verification == "legacy-unverified")
		if err != nil || len(key) != ed25519.PublicKeySize || id != contact.DeviceID || DeviceID(key) != id || Fingerprint(key) != contact.Fingerprint || !validLink || !validAddress(contact.Address) || contact.Conversation != "" && seen[contact.Conversation] {
			return fmt.Errorf("invalid trusted device record")
		}
		seen[contact.Conversation] = true
		if file.Version == 2 && !validVerification(contact) {
			return fmt.Errorf("invalid device verification state")
		}
	}
	m.contacts = file.Contacts
	if file.Version == 1 {
		if err := preserveTrustMigration(m.path, data); err != nil {
			return err
		}
		for id, contact := range m.contacts {
			contact.Verification, contact.PairingID, contact.ApprovedAt = "legacy-unverified", "", 0
			m.contacts[id] = contact
		}
		return m.saveLocked()
	}
	// A process cannot resume a half-completed mutual acknowledgement.
	changed := false
	for id, contact := range m.contacts {
		if contact.Verification == "pending" {
			contact.Verification, contact.PairingID, contact.ApprovedAt = "legacy-unverified", "", 0
			m.contacts[id] = contact
			changed = true
		}
	}
	if changed {
		return m.saveLocked()
	}
	return nil
}

// Caller holds mu. Never publish a trust change until its durable replacement
// succeeds. Only public keys and routing links go here, never the private seed.
func (m *Manager) saveLocked() error {
	data, err := json.MarshalIndent(trustFile{2, m.Identity.ID, m.contacts}, "", "  ")
	if err != nil {
		return err
	}
	file, err := os.CreateTemp(filepath.Dir(m.path), ".trust-*")
	if err != nil {
		return err
	}
	name := file.Name()
	defer os.Remove(name)
	err = file.Chmod(0600)
	if err == nil {
		_, err = file.Write(data)
	}
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(name, m.path)
	}
	return err
}

func (m *Manager) contact(target string) (Contact, bool) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return Contact{}, false
	}
	for _, contact := range m.contacts {
		if (contact.DeviceID == target || contact.Conversation == target) && approved(contact) {
			return contact, true
		}
	}
	return Contact{}, false
}
func (m *Manager) DeviceFor(target string) (string, error) {
	if contact, ok := m.contact(target); ok {
		return contact.DeviceID, nil
	}
	return "", m.pairingRequired(target)
}
func (m *Manager) Conversation(id string) (string, bool) {
	contact, ok := m.contact(id)
	return contact.Conversation, ok
}
func (m *Manager) Trusted(id string) bool { _, ok := m.contact(id); return ok }
func (m *Manager) Route(target string) (string, bool) {
	contact, ok := m.contact(target)
	return contact.Address, ok
}

func (m *Manager) Revoke(id string) error {
	return m.setRevoked(id, true, false)
}
func (m *Manager) Unblock(id string) error { return m.setRevoked(id, false, false) }
func (m *Manager) Forget(id string) error  { return m.setRevoked(id, true, true) }

func (m *Manager) setRevoked(id string, blocked, forget bool) error {
	m.mu.Lock()
	contact, ok := m.contacts[id]
	if !ok {
		m.mu.Unlock()
		return fmt.Errorf("paired device not found")
	}
	old := contact
	if !blocked && contact.Verification == "reset" {
		m.mu.Unlock()
		return fmt.Errorf("this saved key was reset; its old identity remains blocked")
	}
	contact.Revoked = blocked
	if forget {
		contact.Conversation = ""
		contact.Verification, contact.PairingID, contact.ApprovedAt = "reset", "", 0
	}
	m.contacts[id] = contact
	if err := m.saveLocked(); err != nil {
		m.contacts[id] = old
		m.mu.Unlock()
		return err
	}
	var connections []*guardedConn
	for conn := range m.connections {
		if conn.device == id {
			connections = append(connections, conn)
		}
	}
	for _, session := range m.sessions {
		if session.DeviceID == id {
			session.cancel()
		}
	}
	m.mu.Unlock()
	for _, conn := range connections {
		_ = conn.Close()
	}
	return nil
}
