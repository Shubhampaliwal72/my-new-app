package security

import (
	"encoding/hex"
	"fmt"
	"os"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func approved(c Contact) bool {
	return !c.Revoked && c.Verification == "paired" && c.PairingID != "" && c.ApprovedAt > 0
}
func validVerification(c Contact) bool {
	switch c.Verification {
	case "legacy-unverified", "reset":
		return c.PairingID == "" && c.ApprovedAt == 0 && (c.Verification != "reset" || c.Revoked)
	case "pending", "paired":
		id, err := hex.DecodeString(c.PairingID)
		return err == nil && len(id) == 32 && c.ApprovedAt > 0 && validAddress(c.Conversation)
	}
	return false
}
func preserveTrustMigration(filename string, data []byte) (err error) {
	backup := filename + ".before-explicit-pairing-v2.bak"
	f, err := os.OpenFile(backup, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if os.IsExist(err) {
		info, statErr := os.Lstat(backup)
		if statErr != nil {
			return statErr
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("trust migration backup must be a regular file")
		}
		previous, readErr := os.ReadFile(backup)
		if readErr != nil {
			return fmt.Errorf("could not read trust migration backup: %w", readErr)
		}
		// Refuse a stale/partial copy rather than replacing the original trust.
		if string(previous) != string(data) {
			return fmt.Errorf("trust migration backup differs; preserve both files before recovery")
		}
		return nil
	}
	if err != nil {
		return fmt.Errorf("could not preserve trust migration backup: %w", err)
	}
	defer func() {
		if err != nil {
			_ = os.Remove(backup)
		}
	}()
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}
	return err
}
func (m *Manager) pairingRequired(target string) error {
	if m.blockedTarget(target) {
		return domain.SecurityError{Code: "DEVICE_BLOCKED", Reason: "This device is blocked. Review Device privacy before pairing."}
	}
	return domain.SecurityError{Code: "PAIRING_REQUIRED", Reason: "Pair this device and compare the code on both PCs before messaging. Update Lymora on both PCs if pairing is unavailable."}
}
func (m *Manager) ApprovalToken(target string) (string, error) {
	c, ok := m.contact(target)
	if !ok {
		return "", m.pairingRequired(target)
	}
	return c.PairingID, nil
}
func (m *Manager) ScheduleReviewed(target, token string) bool {
	current, err := m.ApprovalToken(target)
	return err == nil && token != "" && current == token
}
func (m *Manager) activatePair(s *Session) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.contacts[s.DeviceID]
	if !ok || c.Revoked || c.PairingID != s.ID || m.activePairs[s.DeviceID] != s || m.closed {
		return fmt.Errorf("pairing cancelled or replaced")
	}
	select {
	case <-s.done:
		return fmt.Errorf("pairing cancelled")
	default:
	}
	c.Verification = "paired"
	m.contacts[s.DeviceID] = c
	if err := m.saveLocked(); err != nil {
		c.Verification = "pending"
		m.contacts[s.DeviceID] = c
		return err
	}
	return nil
}
func (m *Manager) abortPair(s *Session) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, exists := m.contacts[s.DeviceID]
	if !exists || c.PairingID != s.ID || c.Verification != "pending" {
		return
	}
	previous := c
	c.Verification, c.PairingID, c.ApprovedAt = "legacy-unverified", "", 0
	m.contacts[s.DeviceID] = c
	if m.saveLocked() != nil {
		m.contacts[s.DeviceID] = previous
	}
}
func (m *Manager) BlockRequest(id string) error {
	m.mu.Lock()
	s := m.sessions[id]
	if s == nil || s.DeviceID == "" || s.PublicKey == "" || time.Now().UnixMilli() >= s.ExpiresAt {
		m.mu.Unlock()
		return fmt.Errorf("pairing request expired")
	}
	c, exists := m.contacts[s.DeviceID]
	if !exists && len(m.contacts) >= 4096 {
		m.mu.Unlock()
		return fmt.Errorf("saved device limit reached")
	}
	if !exists {
		c = Contact{DeviceID: s.DeviceID, PublicKey: s.PublicKey, Fingerprint: s.Fingerprint, Name: s.Name, Address: s.Address, Verification: "legacy-unverified"}
	}
	old := c
	c.Revoked = true
	m.contacts[s.DeviceID] = c
	if err := m.saveLocked(); err != nil {
		if exists {
			m.contacts[s.DeviceID] = old
		} else {
			delete(m.contacts, s.DeviceID)
		}
		m.mu.Unlock()
		return err
	}
	s.State = "cancelled"
	s.cancel()
	var closeList []*guardedConn
	for conn := range m.connections {
		if conn.device == s.DeviceID {
			closeList = append(closeList, conn)
		}
	}
	m.mu.Unlock()
	for _, conn := range closeList {
		_ = conn.Close()
	}
	return nil
}
