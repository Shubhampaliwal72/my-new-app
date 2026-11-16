package security

import (
	"bytes"
	"crypto/ed25519"
	"crypto/tls"
	"encoding/base64"
	"io"
	"net"
	"strings"
	"sync"
	"testing"
	"time"
)

func TestForgedPairingConfirmationAndExpiryCannotEstablishTrust(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	conn, err := a.manager.client(b.self.ID, PairProtocol, "", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	local, _ := a.manager.hello()
	if err = writeControl(conn, local); err != nil {
		t.Fatal(err)
	}
	var remote hello
	if err = readControl(conn, &remote); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(b.manager, "compare") != nil })
	s := session(b.manager, "compare")
	if err = b.manager.Confirm(s.ID, a.self.ID); err != nil {
		t.Fatal(err)
	}
	var proof confirmation
	if err = readControl(conn, &proof); err != nil {
		t.Fatal(err)
	}
	wrong := ed25519.Sign(a.manager.Identity.key, []byte("old-session-transcript"))
	if err = writeControl(conn, confirmation{base64.StdEncoding.EncodeToString(wrong)}); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(b.manager, "failed") != nil })
	if b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("replayed or forged confirmation created trust")
	}
	b.manager.mu.Lock()
	b.manager.sessions[s.ID].ExpiresAt = time.Now().Add(-time.Second).UnixMilli()
	b.manager.sessions[s.ID].State = "compare"
	b.manager.mu.Unlock()
	if b.manager.Confirm(s.ID, a.self.ID) == nil {
		t.Fatal("expired pairing accepted")
	}
}

type capturedConn struct {
	net.Conn
	mu      sync.Mutex
	written bytes.Buffer
}

func (c *capturedConn) Write(b []byte) (int, error) {
	c.mu.Lock()
	_, _ = c.written.Write(b)
	c.mu.Unlock()
	return c.Conn.Write(b)
}
func TestTLSBytesDoNotExposeApplicationPayload(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	raw, err := net.DialTimeout("tcp", b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	capture := &capturedConn{Conn: raw}
	conn := tls.Client(capture, a.manager.tlsConfig(DataProtocol, b.manager.Identity.ID))
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	if err = conn.Handshake(); err != nil {
		t.Fatal(err)
	}
	var ready map[string]string
	if readControl(conn, &ready) != nil || ready["ready"] != b.manager.Identity.ID || writeControl(conn, map[string]string{"ready": a.manager.Identity.ID}) != nil {
		t.Fatal("paired connection acknowledgement failed")
	}
	incoming := <-b.data
	defer incoming.Close()
	secret := []byte("LYMORA-PRIVATE-CONTENT-" + strings.Repeat("sensitive-text-", 50))
	if _, err = conn.Write(secret); err != nil {
		t.Fatal(err)
	}
	got := make([]byte, len(secret))
	if _, err = io.ReadFull(incoming, got); err != nil || !bytes.Equal(got, secret) {
		t.Fatal("encrypted payload did not arrive intact")
	}
	capture.mu.Lock()
	exposed := bytes.Contains(capture.written.Bytes(), secret) || bytes.Contains(capture.written.Bytes(), []byte("LYMORA-PRIVATE-CONTENT"))
	capture.mu.Unlock()
	if exposed {
		t.Fatal("application plaintext was written to the raw socket")
	}
}
func TestDiscoveryHintsCannotReplaceAPinnedDevice(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	// The current endpoint is deliberately unavailable. A forged discovery hint
	// leads to a different key and must fail, even with an identical name.
	a.manager.Hint(b.manager.Identity.ID, c.self.ID)
	if conn, err := a.manager.Dial(b.self.ID, "127.0.0.1:1", time.Second); err == nil {
		_ = conn.Close()
		t.Fatal("address hint replaced a pinned key")
	}
	// Moving the same identity to a verified endpoint preserves the explicit
	// conversation link rather than deriving trust from an address.
	a.manager.Hint(b.manager.Identity.ID, b.self.ID)
	conn, err := a.manager.Dial(b.self.ID, "127.0.0.1:1", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if conversation, ok := a.manager.Conversation(b.manager.Identity.ID); !ok || conversation != b.self.ID {
		t.Fatal("routing hint changed history identity")
	}
}
