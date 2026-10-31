package security

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"net"
	"time"
)

func (m *Manager) Confirm(id, link string) error {
	if !validAddress(link) {
		return fmt.Errorf("select the conversation to link explicitly")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[id]
	if !ok || s.State != "compare" || time.Now().UnixMilli() >= s.ExpiresAt {
		return fmt.Errorf("pairing request expired or already handled")
	}
	for _, c := range m.contacts {
		if c.Conversation == link && c.DeviceID != s.DeviceID && !c.Revoked {
			return fmt.Errorf("this conversation is connected to a different device; disconnect it in Device connections before connecting a replacement")
		}
	}
	s.link = link
	s.State = "confirming"
	s.decision <- true
	return nil
}
func (m *Manager) Cancel(id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	s, ok := m.sessions[id]
	if !ok {
		return fmt.Errorf("pairing request not found")
	}
	s.State = "cancelled"
	s.cancel()
	delete(m.sessions, id)
	return nil
}
func (m *Manager) finishPair(s *Session, key ed25519.PublicKey) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	select {
	case <-s.done:
		return fmt.Errorf("pairing cancelled")
	default:
	}
	if m.closed {
		return fmt.Errorf("device security stopped")
	}
	if s.link == "" || time.Now().UnixMilli() >= s.ExpiresAt {
		return fmt.Errorf("pairing expired")
	}
	for _, c := range m.contacts {
		if c.Conversation == s.link && c.DeviceID != s.DeviceID && !c.Revoked {
			return fmt.Errorf("conversation already linked to another identity")
		}
	}
	previous := make(map[string]Contact, len(m.contacts))
	for id, c := range m.contacts {
		previous[id] = c
	}
	for id, c := range m.contacts {
		if id != s.DeviceID && c.Conversation == s.link && c.Revoked {
			c.Conversation = ""
			m.contacts[id] = c
		}
	}
	m.contacts[s.DeviceID] = Contact{DeviceID: s.DeviceID, PublicKey: base64.StdEncoding.EncodeToString(key), Fingerprint: Fingerprint(key), Name: s.Name, Conversation: s.link, Address: s.Address}
	if err := m.saveLocked(); err != nil {
		m.contacts = previous
		return fmt.Errorf("could not save device trust")
	}
	return nil
}
func (m *Manager) recordPairError(address, detail string) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if len(m.sessions) < 8 {
		m.sessions[address] = &Session{ID: address, Address: address, State: "failed", Error: detail, ExpiresAt: time.Now().Add(time.Minute).UnixMilli(), done: make(chan struct{}), conn: nilConn{}}
	}
}

type nilConn struct{ net.Conn }

func (nilConn) Close() error { return nil }
