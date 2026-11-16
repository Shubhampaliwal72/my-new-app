package security

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"crypto/tls"
	"encoding/base64"
	"io"
	"net"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

type fixture struct {
	manager  *Manager
	self     *domain.Peer
	listener net.Listener
	data     chan net.Conn
	done     chan struct{}
	workers  sync.WaitGroup
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	seed := make([]byte, 32)
	if _, err := rand.Read(seed); err != nil {
		t.Fatal(err)
	}
	identity, err := NewIdentity(seed)
	if err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	self := &domain.Peer{DeviceID: identity.ID, ID: listener.Addr().String(), DisplayName: "Same untrusted name", IPAddress: "127.0.0.1", TCPPort: listener.Addr().(*net.TCPAddr).Port}
	m, err := New(identity, t.TempDir(), func() *domain.Peer { return self }, func() []*domain.Peer { return nil })
	if err != nil {
		t.Fatal(err)
	}
	f := &fixture{manager: m, self: self, listener: listener, data: make(chan net.Conn, 16), done: make(chan struct{})}
	go func() {
		defer close(f.done)
		for {
			raw, err := listener.Accept()
			if err != nil {
				return
			}
			f.workers.Add(1)
			go func() {
				defer f.workers.Done()
				conn, err := m.Accept(raw)
				if err != nil {
					_ = raw.Close()
					return
				}
				select {
				case f.data <- conn:
				default:
					_ = conn.Close()
				}
			}()
		}
	}()
	t.Cleanup(func() { _ = listener.Close(); <-f.done; m.Close(); f.workers.Wait() })
	return f
}
func await(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(4 * time.Second)
	for !condition() {
		if time.Now().After(deadline) {
			t.Fatal("security condition timed out")
		}
		time.Sleep(5 * time.Millisecond)
	}
}
func session(m *Manager, state string) *Session {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, s := range m.sessions {
		if s.State == state {
			return &Session{ID: s.ID, DeviceID: s.DeviceID, Comparison: s.Comparison, State: s.State, Address: s.Address}
		}
	}
	return nil
}
func pair(t *testing.T, a, b *fixture) {
	t.Helper()
	previouslyA, previouslyB := a.manager.Trusted(b.manager.Identity.ID), b.manager.Trusted(a.manager.Identity.ID)
	if err := a.manager.StartPair(b.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(a.manager, "compare") != nil && session(b.manager, "compare") != nil })
	as, bs := session(a.manager, "compare"), session(b.manager, "compare")
	if as.Comparison != bs.Comparison || len(as.Comparison) != 64 {
		t.Fatal("full transcript fingerprints differ")
	}
	if a.manager.Trusted(b.manager.Identity.ID) && !previouslyA || b.manager.Trusted(a.manager.Identity.ID) && !previouslyB {
		t.Fatal("discovery/request silently trusted a device")
	}
	if err := a.manager.Confirm(as.ID, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if a.manager.Trusted(b.manager.Identity.ID) && !previouslyA {
		t.Fatal("one-sided approval established trust")
	}
	if err := b.manager.Confirm(bs.ID, a.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool {
		a.manager.mu.Lock()
		ap := a.manager.sessions[as.ID].State == "paired"
		ap = ap && !a.manager.requests[b.self.ID]
		a.manager.mu.Unlock()
		b.manager.mu.Lock()
		bp := b.manager.sessions[bs.ID].State == "paired"
		bp = bp && !b.manager.requests[a.self.ID]
		b.manager.mu.Unlock()
		return ap && bp
	})
}

func TestMutualPairingPinnedTLSAndRevocation(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if _, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second); err == nil {
		t.Fatal("unpaired connection allowed")
	}
	pair(t, a, b)
	out, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer out.Close()
	var incoming net.Conn
	select {
	case incoming = <-b.data:
	case <-time.After(time.Second):
		t.Fatal("no authenticated inbound connection")
	}
	defer incoming.Close()
	if out.(*guardedConn).Conn.(*tls.Conn).ConnectionState().Version != tls.VersionTLS13 {
		t.Fatal("TLS downgrade")
	}
	message := domain.MessagePayload{DeviceID: a.manager.Identity.ID, TargetDeviceID: b.manager.Identity.ID, ProtocolVersion: 3, TCPPort: a.self.TCPPort}
	if err := b.manager.CheckIncoming(incoming, &message); err != nil || message.AuthenticatedConversation != a.self.ID {
		t.Fatalf("authenticated sender was not bound: %v", err)
	}
	message.DeviceID = b.manager.Identity.ID
	if b.manager.CheckIncoming(incoming, &message) == nil {
		t.Fatal("sender impersonation accepted")
	}
	message.DeviceID = a.manager.Identity.ID
	message.ProtocolVersion = 2
	if b.manager.CheckIncoming(incoming, &message) == nil {
		t.Fatal("legacy protocol accepted")
	}
	if err := b.manager.Revoke(a.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := incoming.Write([]byte("must not send")); err == nil {
		t.Fatal("revoked active connection usable")
	}
	if b.manager.CheckIncoming(incoming, &message) == nil {
		t.Fatal("revoked buffered frame accepted")
	}
	reloaded, err := New(b.manager.Identity, filepath.Dir(b.manager.path), func() *domain.Peer { return b.self }, func() []*domain.Peer { return nil })
	if err != nil || reloaded.Trusted(a.manager.Identity.ID) {
		t.Fatalf("revocation did not survive restart: %v", err)
	}
}
func TestIdentityStoreRejectsReplacementAndNeverContainsSeed(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	data, err := os.ReadFile(a.manager.path)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(data, []byte(base64.StdEncoding.EncodeToString(a.manager.Identity.key.Seed()))) || bytes.Contains(data, []byte(base64.StdEncoding.EncodeToString(a.manager.Identity.key))) {
		t.Fatal("private material leaked into trust state")
	}
	if _, err := New(b.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil }); err == nil {
		t.Fatal("changed device identity silently accepted")
	}
	if err := os.WriteFile(a.manager.path, []byte(`{"version":1,"contacts":{}}`), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil }); err == nil {
		t.Fatal("damaged trust store accepted")
	}
}
func TestQueuedRecipientsRemainBoundToDeviceKeys(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	legacy := domain.MessagePayload{}
	if a.manager.CheckBound(&legacy, b.self.ID) == nil {
		t.Fatal("legacy queued message automatically approved")
	}
	if err := a.manager.Bind(&legacy, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if legacy.TargetDeviceID != b.manager.Identity.ID || legacy.DeviceID != a.manager.Identity.ID {
		t.Fatal("missing stable identity binding")
	}
	legacy.TargetDeviceID = a.manager.Identity.ID
	if a.manager.Bind(&legacy, b.self.ID) == nil {
		t.Fatal("message recipient key replaced")
	}
	if err := a.manager.Revoke(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if a.manager.Bind(&legacy, b.self.ID) == nil {
		t.Fatal("revoked queued message resumed")
	}
}
func TestUnpairedCertificatePlaintextAndTLS12AreRejected(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	plain, err := net.DialTimeout("tcp", b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	_ = plain.SetDeadline(time.Now().Add(time.Second))
	_, _ = plain.Write([]byte("{\"type\":\"CLEAR_CHAT\"}\n"))
	_, _ = io.ReadAll(plain)
	_ = plain.Close()
	config := c.manager.tlsConfig(DataProtocol, b.manager.Identity.ID)
	config.VerifyConnection = func(state tls.ConnectionState) error { _, err := certificateKey(state); return err }
	conn, err := tls.DialWithDialer(&net.Dialer{Timeout: time.Second}, "tcp", b.self.ID, config)
	if err == nil {
		_ = conn.SetDeadline(time.Now().Add(time.Second))
		_, _ = conn.Write([]byte("unauthorized"))
		var answer [1]byte
		if _, err = conn.Read(answer[:]); err == nil {
			t.Fatal("unpaired certificate reached data handler")
		}
		_ = conn.Close()
	}
	select {
	case conn := <-b.data:
		_ = conn.Close()
		t.Fatal("unauthorized connection admitted")
	default:
	}
	config.MinVersion = tls.VersionTLS12
	config.MaxVersion = tls.VersionTLS12
	if conn, err = tls.DialWithDialer(&net.Dialer{Timeout: time.Second}, "tcp", b.self.ID, config); err == nil {
		_ = conn.Close()
		t.Fatal("TLS 1.2 downgrade accepted")
	}
}
func TestPairingComparisonBindsKeysRolesAndNonces(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	first, _ := a.manager.hello()
	second, _ := b.manager.hello()
	public := func(f *fixture) ed25519.PublicKey { return f.manager.Identity.key.Public().(ed25519.PublicKey) }
	original := comparison(first, second, public(a), public(b))
	if original == comparison(first, second, public(a), public(c)) || original == comparison(second, first, public(b), public(a)) {
		t.Fatal("pairing transcript omitted keys or roles")
	}
	second.Nonce, _ = randomID()
	if original == comparison(first, second, public(a), public(b)) {
		t.Fatal("pairing nonce replay")
	}
}
func TestPairingCancellationAndRequestLimits(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if err := a.manager.StartPair(b.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(b.manager, "compare") != nil })
	s := session(b.manager, "compare")
	if err := b.manager.Cancel(s.ID); err != nil {
		t.Fatal(err)
	}
	if b.manager.Confirm(s.ID, a.self.ID) == nil || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("cancelled pairing approved")
	}
	if b.manager.StartPair("https://example.com") == nil {
		t.Fatal("non-LAN pairing destination accepted")
	}
	for i := 0; i < 5; i++ {
		_ = b.manager.reserve("192.0.2.1")
	}
	if b.manager.reserve("192.0.2.1") {
		t.Fatal("pairing request rate not bounded")
	}
}
