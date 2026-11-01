package security

import (
	"context"
	"crypto/tls"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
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
				return fmt.Errorf("secure protocol mismatch; update both devices")
			}
			id := DeviceID(key)
			if id == m.Identity.ID {
				return fmt.Errorf("cannot connect a device to itself")
			}
			if protocol == AutoProtocol && m.blockedTarget(id) {
				return domain.SecurityError{Code: "DEVICE_BLOCKED", Reason: "This device is blocked. Unblock it in Device privacy to resume messaging."}
			}
			if protocol == AutoProtocol && expected != "" && id != expected {
				return domain.SecurityError{Code: "DEVICE_KEY_CHANGED", Reason: "This device's saved connection changed. Reconnect the device, then retry your message."}
			}
			if protocol == DataProtocol && (id != expected && expected != "" || !m.Trusted(id)) {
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
		return nil, err
	}
	conn := tls.Client(raw, m.tlsConfig(protocol, expected))
	if err = conn.HandshakeContext(ctx); err != nil {
		_ = raw.Close()
		return nil, fmt.Errorf("encrypted connection failed; check that both PCs are running the updated Lymora: %w", err)
	}
	return conn, nil
}
func (m *Manager) Dial(target, address string, timeout time.Duration) (net.Conn, error) {
	contact, ok := m.contact(target)
	if !ok {
		return nil, domain.SecurityError{Reason: "The recipient's encryption key is not available yet."}
	}
	conn, err := m.client(address, AutoProtocol, contact.DeviceID, timeout)
	if err != nil {
		if hint := m.hint(contact.DeviceID); hint != "" && hint != address {
			conn, err = m.client(hint, AutoProtocol, contact.DeviceID, timeout)
			if err == nil {
				address = hint
			}
		}
	}
	if err != nil {
		return nil, err
	}
	if _, _, err = m.automaticExchange(conn, contact.Conversation, true, false); err != nil {
		_ = conn.Close()
		return nil, err
	}
	if err = m.recordEndpoint(contact.DeviceID, address); err != nil {
		_ = conn.Close()
		return nil, fmt.Errorf("could not save verified device route")
	}
	return m.guard(conn, contact.DeviceID)
}

// Accept is the only production entry into the LAN application-frame reader.
// Automatic TLS learns new keys before any application frames are admitted.
func (m *Manager) Accept(raw net.Conn) (net.Conn, error) {
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil, fmt.Errorf("device security stopped")
	}
	m.raw[raw] = true
	m.mu.Unlock()
	defer func() { m.mu.Lock(); delete(m.raw, raw); m.mu.Unlock() }()
	select {
	case m.slots <- struct{}{}:
		defer func() { <-m.slots }()
	default:
		return nil, fmt.Errorf("secure handshake capacity reached")
	}
	config := m.tlsConfig(DataProtocol, "")
	config.GetConfigForClient = func(hello *tls.ClientHelloInfo) (*tls.Config, error) {
		if len(hello.SupportedProtos) != 1 {
			return nil, fmt.Errorf("secure protocol required")
		}
		protocol := hello.SupportedProtos[0]
		if protocol != DataProtocol && protocol != AutoProtocol && protocol != PairProtocol && protocol != ProbeProtocol {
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
	case AutoProtocol:
		host, _, _ := net.SplitHostPort(conn.RemoteAddr().String())
		if !m.Trusted(DeviceID(key)) && !m.reserveAutomatic(host) {
			return nil, fmt.Errorf("too many new device connections; retry shortly")
		}
		contact, controlOnly, err := m.automaticExchange(conn, "", false, false)
		if err != nil {
			return nil, err
		}
		if controlOnly {
			return nil, fmt.Errorf("automatic device-key exchange completed")
		}
		return m.guard(conn, contact.DeviceID)
	case PairProtocol:
		m.receivePair(conn, key)
		return nil, fmt.Errorf("pairing control completed")
	case ProbeProtocol:
		_ = conn.SetWriteDeadline(time.Now().Add(time.Second))
		_ = writeControl(conn, map[string]string{"name": m.Self().DisplayName})
		return nil, fmt.Errorf("discovery control completed")
	case DataProtocol:
		return m.guard(conn, DeviceID(key))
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
	if m.closed || !ok || contact.Revoked {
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
