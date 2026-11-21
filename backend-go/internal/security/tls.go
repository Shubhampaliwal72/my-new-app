package security

import (
	"context"
	"crypto/tls"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strings"
	"time"
)

func (m *Manager) tlsConfig(protocol, expected string) *tls.Config {
	return &tls.Config{MinVersion: tls.VersionTLS13, MaxVersion: tls.VersionTLS13, Certificates: []tls.Certificate{m.Identity.certificate}, ClientAuth: tls.RequireAnyClientCert, SessionTicketsDisabled: true, NextProtos: []string{protocol},
		// Deliberate replacement of Web PKI by exact device-key verification.
		InsecureSkipVerify: true,
		VerifyConnection: func(state tls.ConnectionState) error {
			key, err := certificateKey(state)
			if err != nil {
				return err
			}
			if state.NegotiatedProtocol != protocol {
				return domain.ConnectionFailure{Code: "SECURE_CONNECTION_FAILED", Reason: "secure protocol mismatch; update both devices"}
			}
			id := DeviceID(key)
			if id == m.Identity.ID {
				return fmt.Errorf("cannot connect a device to itself")
			}
			if protocol == PairProtocol && m.blockedTarget(id) {
				return domain.SecurityError{Code: "DEVICE_BLOCKED", Reason: "This device is blocked. Unblock it in Device privacy to resume messaging."}
			}
			if expected != "" && id != expected {
				return domain.SecurityError{Code: "DEVICE_KEY_CHANGED", Reason: "This device's saved connection changed. Reconnect the device, then retry your message."}
			}
			if (protocol == DataProtocol || protocol == ControlProtocol || protocol == EditProtocol || protocol == DeleteProtocol || protocol == ReactionProtocol || protocol == PinProtocol) && (id != expected && expected != "" || !m.Trusted(id)) {
				return domain.SecurityError{Reason: "This device is blocked or its saved key is unavailable. Review Privacy settings."}
			}
			return nil
		}}
}
func (m *Manager) client(address, protocol, expected string, timeout time.Duration) (*tls.Conn, error) {
	ctx, cancel := context.WithTimeout(m.context, timeout)
	defer cancel()
	raw, err := (&net.Dialer{}).DialContext(ctx, "tcp", address)
	if err != nil {
		return nil, domain.ConnectionFailure{Code: "CONNECTION_UNAVAILABLE", Reason: "could not reach the other PC", Cause: err}
	}
	conn := tls.Client(raw, m.tlsConfig(protocol, expected))
	if err = conn.HandshakeContext(ctx); err != nil {
		_ = raw.Close()
		return nil, protocolHandshakeFailure(protocol, err)
	}
	return conn, nil
}

func protocolHandshakeFailure(protocol string, err error) error {
	if protocol == FileProtocol && strings.Contains(strings.ToLower(err.Error()), "tls: no application protocol") {
		return domain.ConnectionFailure{Code: "FILE_PROTOCOL_UNSUPPORTED", Reason: "the paired PC does not support resumable file transfers", Cause: err}
	}
	return domain.ConnectionFailure{Code: "SECURE_CONNECTION_FAILED", Reason: "encrypted connection failed; check compatible updated Lymora builds and pairing on both PCs", Cause: err}
}

func (m *Manager) Dial(target, address string, timeout time.Duration) (net.Conn, error) {
	return m.dialApproved(target, address, DataProtocol, timeout)
}
func (m *Manager) dialApproved(target, address, protocol string, timeout time.Duration) (net.Conn, error) {
	contact, ok := m.contact(target)
	if !ok {
		return nil, domain.SecurityError{Reason: "The recipient's encryption key is not available yet."}
	}
	conn, err := m.client(address, protocol, contact.DeviceID, timeout)
	if err != nil {
		if hint := m.hint(contact.DeviceID); hint != "" && hint != address {
			conn, err = m.client(hint, protocol, contact.DeviceID, timeout)
			if err == nil {
				address = hint
			}
		}
	}
	if err != nil {
		return nil, err
	}
	_ = conn.SetDeadline(time.Now().Add(timeout))
	var ready map[string]string
	if readControl(conn, &ready) != nil || ready["ready"] != contact.DeviceID || writeControl(conn, map[string]string{"ready": m.Identity.ID}) != nil {
		_ = conn.Close()
		return nil, domain.ConnectionFailure{Code: "PAIRING_UNCONFIRMED", Reason: "peer did not admit the paired connection; review pairing on both PCs"}
	}
	_ = conn.SetDeadline(time.Time{})
	if err = m.recordEndpoint(contact.DeviceID, address); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("could not save verified device route")
	}
	return m.guard(conn, contact.DeviceID)
}

// Accept is the only production entry into the LAN application-frame reader.
// Only approved pinned keys enter application-frame processing.
func (m *Manager) Accept(raw net.Conn) (net.Conn, error) {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil, fmt.Errorf("device security stopped")
	}
	m.acceptWorkers.Add(1)
	defer m.acceptWorkers.Done()
	m.raw[raw] = true
	m.mu.Unlock()
	defer func() { m.mu.Lock(); delete(m.raw, raw); m.mu.Unlock() }()
	releaseHandshakeSlot := true
	select {
	case m.slots <- struct{}{}:
		defer func() {
			if releaseHandshakeSlot {
				<-m.slots
			}
		}()
	default:
		return nil, fmt.Errorf("secure handshake capacity reached")
	}
	config := m.tlsConfig(DataProtocol, "")
	config.GetConfigForClient = func(hello *tls.ClientHelloInfo) (*tls.Config, error) {
		if len(hello.SupportedProtos) != 1 {
			return nil, fmt.Errorf("secure protocol required")
		}
		protocol := hello.SupportedProtos[0]
		if protocol != DataProtocol && protocol != PairProtocol && protocol != ProbeProtocol && protocol != ControlProtocol && protocol != EditProtocol && protocol != DeleteProtocol && protocol != ReactionProtocol && protocol != PinProtocol && protocol != FileProtocol {
			return nil, fmt.Errorf("unsupported secure protocol")
		}
		return m.tlsConfig(protocol, ""), nil
	}
	conn := tls.Server(raw, config)
	ctx, cancel := context.WithTimeout(m.context, 5*time.Second)
	defer cancel()
	if err := conn.HandshakeContext(ctx); err != nil {
		return nil, err
	}
	key, err := certificateKey(conn.ConnectionState())
	if err != nil {
		return nil, err
	}
	switch conn.ConnectionState().NegotiatedProtocol {
	case PairProtocol:
		m.receivePair(conn, key)
		return nil, fmt.Errorf("pairing control completed")
	case ProbeProtocol:
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = writeControl(conn, map[string]string{"name": m.Self().DisplayName})
		return nil, fmt.Errorf("discovery control completed")
	case DataProtocol, ControlProtocol, EditProtocol, DeleteProtocol, ReactionProtocol, PinProtocol, FileProtocol:
		guard, err := m.guard(conn, DeviceID(key))
		if err != nil {
			return nil, err
		}
		_ = guard.SetDeadline(time.Now().Add(3 * time.Second))
		var ready map[string]string
		if writeControl(guard, map[string]string{"ready": m.Identity.ID}) != nil || readControl(guard, &ready) != nil || ready["ready"] != DeviceID(key) {
			_ = guard.Close()
			return nil, fmt.Errorf("paired connection acknowledgement failed")
		}
		_ = guard.SetDeadline(time.Time{})
		if conn.ConnectionState().NegotiatedProtocol == FileProtocol {
			// The short handshake slot is returned before the dedicated stream is
			// serviced; long transfers cannot starve new pairing/control handshakes.
			<-m.slots
			releaseHandshakeSlot = false
			if m.FileHandler == nil {
				_ = guard.Close()
				return nil, fmt.Errorf("resumable file handling unavailable")
			}
			if err := m.FileHandler(guard, DeviceID(key)); err != nil {
				_ = guard.Close()
				return nil, err
			}
			_ = guard.Close()
			return nil, fmt.Errorf("resumable file stream completed")
		}
		if conn.ConnectionState().NegotiatedProtocol == DeleteProtocol {
			m.serveDelete(guard, DeviceID(key))
			_ = guard.Close()
			return nil, fmt.Errorf("delete control completed")
		}
		if conn.ConnectionState().NegotiatedProtocol == ReactionProtocol {
			m.serveReaction(guard, DeviceID(key))
			_ = guard.Close()
			return nil, fmt.Errorf("reaction control completed")
		}
		if conn.ConnectionState().NegotiatedProtocol == PinProtocol {
			m.servePin(guard, DeviceID(key))
			_ = guard.Close()
			return nil, fmt.Errorf("pin control completed")
		}
		if conn.ConnectionState().NegotiatedProtocol == EditProtocol {
			m.serveEdit(guard, DeviceID(key))
			_ = guard.Close()
			return nil, fmt.Errorf("edit control completed")
		}
		if conn.ConnectionState().NegotiatedProtocol == ControlProtocol {
			m.serveClear(guard, DeviceID(key))
			_ = guard.Close()
			return nil, fmt.Errorf("control completed")
		}
		return guard, nil
	}
	return nil, fmt.Errorf("secure protocol required")
}

type guardedConn struct {
	net.Conn
	owner  *Manager
	device string
}

func (m *Manager) guard(conn net.Conn, id string) (net.Conn, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	contact, ok := m.contacts[id]
	if m.closed || !ok || !approved(contact) {
		_ = conn.Close()
		return nil, fmt.Errorf("device is not paired")
	}
	guard := &guardedConn{conn, m, id}
	m.connections[guard] = true
	return guard, nil
}
func (c *guardedConn) Read(b []byte) (int, error) {
	if !c.owner.Trusted(c.device) {
		return 0, fmt.Errorf("device revoked")
	}
	return c.Conn.Read(b)
}
func (c *guardedConn) Write(b []byte) (int, error) {
	if !c.owner.Trusted(c.device) {
		return 0, fmt.Errorf("device revoked")
	}
	return c.Conn.Write(b)
}
func (c *guardedConn) Close() error {
	c.owner.mu.Lock()
	delete(c.owner.connections, c)
	c.owner.mu.Unlock()
	return c.Conn.Close()
}
func (m *Manager) Probe(address string, timeout time.Duration) (bool, string) {
	conn, err := m.client(address, ProbeProtocol, "", timeout)
	if err != nil {
		return false, ""
	}
	defer conn.Close()
	_ = conn.SetReadDeadline(time.Now().Add(timeout))
	var reply struct {
		Name string `json:"name"`
	}
	if readControl(conn, &reply) != nil || len(reply.Name) > 256 {
		return false, ""
	}
	return true, reply.Name
}
