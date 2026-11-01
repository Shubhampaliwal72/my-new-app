package security

import (
	"crypto/ed25519"
	"crypto/tls"
	"encoding/base64"
	"fmt"
	"net"
	"strings"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const AutoProtocol = "lymora-direct/1"

type automaticHello struct {
	hello
	ControlOnly bool `json:"controlOnly"`
}

// The first TLS connection learns a key without user approval (TOFU). This is
// encryption and key continuity, not independent authentication of a person.
func (m *Manager) automaticExchange(conn *tls.Conn, target string, initiator, controlOnly bool) (Contact, bool, error) {
	_ = conn.SetDeadline(time.Now().Add(3 * time.Second))
	local, err := m.hello()
	if err != nil {
		return Contact{}, false, err
	}
	var remote automaticHello
	if initiator {
		err = writeControl(conn, automaticHello{local, controlOnly})
		if err == nil {
			err = readControl(conn, &remote)
		}
	} else {
		err = readControl(conn, &remote)
		controlOnly = remote.ControlOnly
		if err == nil && validHello(remote.hello) {
			err = writeControl(conn, automaticHello{local, controlOnly})
		}
	}
	if err != nil || !validHello(remote.hello) || remote.ControlOnly != controlOnly {
		return Contact{}, false, fmt.Errorf("could not establish the encrypted device connection")
	}
	key, err := certificateKey(conn.ConnectionState())
	if err != nil {
		return Contact{}, false, err
	}
	contact, err := m.rememberDevice(key, remote.hello, conn.RemoteAddr(), target)
	if err != nil {
		return Contact{}, false, err
	}
	if err = writeControl(conn, map[string]string{"ready": m.Identity.ID}); err != nil {
		return Contact{}, false, err
	}
	var ready map[string]string
	if err = readControl(conn, &ready); err != nil || ready["ready"] != contact.DeviceID {
		return Contact{}, false, fmt.Errorf("encrypted device connection was interrupted; retry")
	}
	_ = conn.SetDeadline(time.Time{})
	return contact, controlOnly, nil
}

func (m *Manager) rememberDevice(key ed25519.PublicKey, remote hello, endpoint net.Addr, target string) (Contact, error) {
	host, _, err := net.SplitHostPort(endpoint.String())
	if err != nil {
		return Contact{}, err
	}
	address := net.JoinHostPort(host, fmt.Sprint(remote.Port))
	link := target
	if !validAddress(link) {
		link = address
	}
	id := DeviceID(key)
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return Contact{}, fmt.Errorf("device security stopped")
	}
	previous, exists := m.contacts[id]
	if exists && previous.Revoked {
		m.mu.Unlock()
		return Contact{}, fmt.Errorf("this device is blocked; manage blocked devices in Privacy settings")
	}
	if exists {
		link = previous.Conversation
	}
	for otherID, c := range m.contacts {
		if otherID != id && c.Conversation != "" && (c.Conversation == link || c.Address == address) {
			m.mu.Unlock()
			return Contact{}, domain.SecurityError{Code: "DEVICE_KEY_CHANGED", Reason: "This device's saved connection changed. Reconnect the device, then retry your message."}
		}
	}
	if !exists && len(m.contacts) >= 4096 {
		m.mu.Unlock()
		return Contact{}, fmt.Errorf("saved device limit reached; remove unused saved keys in Privacy settings")
	}
	contact := Contact{DeviceID: id, PublicKey: base64.StdEncoding.EncodeToString(key), Fingerprint: Fingerprint(key), Name: remote.Name, Conversation: link, Address: address}
	if !exists || previous != contact {
		m.contacts[id] = contact
		if err := m.saveLocked(); err != nil {
			if exists {
				m.contacts[id] = previous
			} else {
				delete(m.contacts, id)
			}
			m.mu.Unlock()
			return Contact{}, fmt.Errorf("could not save the encrypted connection's device key")
		}
	}
	m.mu.Unlock()
	if m.OnVerified != nil {
		m.OnVerified(contact)
	}
	return contact, nil
}

func (m *Manager) learnDevice(target string) (string, error) {
	expected := ""
	if strings.HasPrefix(target, "device-v1-") {
		expected = target
	}
	return m.learnExpectedDevice(target, expected)
}

func (m *Manager) learnExpectedDevice(target, expected string) (string, error) {
	address := target
	for _, peer := range m.Peers() {
		if peer.ID == target || peer.DeviceID == target {
			address = net.JoinHostPort(peer.IPAddress, fmt.Sprint(peer.TCPPort))
			break
		}
	}
	if !validAddress(address) {
		return "", fmt.Errorf("this device is unavailable; refresh nearby devices")
	}
	if m.blockedTarget(target) || expected != "" && m.blockedTarget(expected) {
		return "", domain.SecurityError{Code: "DEVICE_BLOCKED", Reason: "This device is blocked. Unblock it in Device privacy to resume messaging."}
	}
	conn, err := m.client(address, AutoProtocol, expected, 2*time.Second)
	if err != nil {
		return "", err
	}
	defer conn.Close()
	key, err := certificateKey(conn.ConnectionState())
	if err != nil {
		return "", err
	}
	if expected != "" && expected != DeviceID(key) {
		return "", fmt.Errorf("the receiving device key does not match this message's recipient")
	}
	contact, _, err := m.automaticExchange(conn, target, true, true)
	return contact.DeviceID, err
}

func (m *Manager) blockedTarget(target string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, c := range m.contacts {
		if c.Revoked && (c.DeviceID == target || c.Conversation != "" && c.Conversation == target) {
			return true
		}
	}
	return false
}

// Automatic handshakes are independent of legacy manual-pairing sessions.
func (m *Manager) reserveAutomatic(ip string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	for source, row := range m.attempts {
		if now.Sub(row.since) > time.Minute {
			delete(m.attempts, source)
		}
	}
	row, exists := m.attempts[ip]
	if m.closed || !exists && len(m.attempts) >= 128 {
		return false
	}
	if !exists {
		row.since = now
	}
	row.count++
	m.attempts[ip] = row
	return row.count <= 5
}
