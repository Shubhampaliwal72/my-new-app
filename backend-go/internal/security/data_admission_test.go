package security

import (
	"crypto/tls"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestDataAdmissionRefusesMissingOrLegacyProtocolAndCertificate(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	for _, scenario := range []struct {
		name     string
		protocol []string
		noCert   bool
	}{
		{"no-alpn", nil, false},
		{"legacy-data", []string{"lymora-data/3"}, false},
		{"legacy-automatic", []string{AutoProtocol}, false},
		{"legacy-pairing", []string{"lymora-pair/1"}, false},
		{"future-data", []string{"lymora-data/999"}, false},
		{"future-pairing", []string{"lymora-pair/999"}, false},
		{"future-control", []string{"lymora-control/999"}, false},
		{"old-edit", []string{"lymora-edit/0"}, false},
		{"future-edit", []string{"lymora-edit/999"}, false},
		{"ambiguous-edit-data", []string{EditProtocol, DataProtocol}, false},
		{"edit-without-certificate", []string{EditProtocol}, true},
		{"future-discovery", []string{"lymora-discovery/999"}, false},
		{"unknown-capability", []string{"future-fast-files/1"}, false},
		{"mixed-current-future", []string{DataProtocol, "lymora-data/999"}, false},
		{"ambiguous-alpn", []string{DataProtocol, PairProtocol}, false},
		{"missing-client-certificate", []string{DataProtocol}, true},
	} {
		t.Run(scenario.name, func(t *testing.T) {
			config := a.manager.tlsConfig(DataProtocol, b.manager.Identity.ID)
			config.NextProtos = scenario.protocol
			if scenario.noCert {
				config.Certificates = nil
			}
			conn, err := tls.DialWithDialer(&net.Dialer{Timeout: time.Second}, "tcp", b.self.ID, config)
			if err == nil {
				defer conn.Close()
				// TLS 1.3 may return locally before the server rejects its client.
				// A real refusal must arrive, rather than merely timing out.
				requireRecordRejected(t, conn)
			}
			select {
			case admitted := <-b.data:
				_ = admitted.Close()
				t.Fatal("unsupported or unauthenticated session reached application reader")
			default:
			}
		})
	}
}

func TestSavedApprovalReloadAuthenticatesFreshSessionWithoutNewPairing(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	reload := func(f *fixture) *Manager {
		m, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil })
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(m.Close)
		return m
	}
	clientManager, serverManager := reload(a), reload(b)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	accepted := make(chan net.Conn, 1)
	failure := make(chan error, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		raw, err := listener.Accept()
		if err != nil {
			failure <- err
			return
		}
		conn, err := serverManager.Accept(raw)
		if err != nil {
			_ = raw.Close()
			failure <- err
			return
		}
		accepted <- conn
	}()
	defer func() { _ = listener.Close(); serverManager.Close(); <-done }()
	conn, err := clientManager.Dial(b.self.ID, listener.Addr().String(), 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	state := conn.(*guardedConn).Conn.(*tls.Conn).ConnectionState()
	if state.Version != tls.VersionTLS13 || state.NegotiatedProtocol != DataProtocol || state.DidResume {
		t.Fatal("reloaded approval did not use a fresh pinned TLS 1.3 session")
	}
	select {
	case inbound := <-accepted:
		defer inbound.Close()
		msg := domain.MessagePayload{DeviceID: a.manager.Identity.ID, TargetDeviceID: b.manager.Identity.ID, ProtocolVersion: 3}
		if err := serverManager.CheckIncoming(inbound, &msg); err != nil || msg.AuthenticatedConversation != a.self.ID {
			t.Fatalf("reload changed authenticated conversation: %v", err)
		}
		if err := serverManager.Revoke(a.manager.Identity.ID); err != nil {
			t.Fatal(err)
		}
		if serverManager.CheckIncoming(inbound, &msg) == nil {
			t.Fatal("revocation failed on reloaded manager")
		}
	case err := <-failure:
		t.Fatal(err)
	case <-time.After(2 * time.Second):
		t.Fatal("reloaded peer was not admitted")
	}
}
