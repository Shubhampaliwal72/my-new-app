package security

import (
	"net"
	"strconv"
)

// Discovery suggests routes, never trusted keys. Try hints only after a failed
// connection to the last verified route, and require the same pinned identity.
func (m *Manager) Hint(id, address string) {
	if !validAddress(address) {
		return
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if contact, ok := m.contacts[id]; ok && !contact.Revoked {
		m.hints[id] = address
	}
}
func (m *Manager) hint(id string) string { m.mu.Lock(); defer m.mu.Unlock(); return m.hints[id] }
func (m *Manager) recordEndpoint(id, address string) error {
	if !validAddress(address) {
		return nil
	}
	m.mu.Lock()
	contact, ok := m.contacts[id]
	if !ok || contact.Revoked {
		m.mu.Unlock()
		return nil
	}
	old := contact
	if contact.Address != address {
		contact.Address = address
		m.contacts[id] = contact
		if err := m.saveLocked(); err != nil {
			m.contacts[id] = old
			m.mu.Unlock()
			return err
		}
	}
	m.mu.Unlock()
	if m.OnVerified != nil {
		m.OnVerified(contact)
	}
	return nil
}
func (m *Manager) incomingEndpoint(conn net.Conn, port int, id string) {
	if port < 1 || port > 65535 {
		return
	}
	host, _, err := net.SplitHostPort(conn.RemoteAddr().String())
	if err != nil {
		return
	}
	_ = m.recordEndpoint(id, net.JoinHostPort(host, strconv.Itoa(port)))
}
