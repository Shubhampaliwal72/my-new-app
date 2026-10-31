package security

import (
	"bytes"
	"crypto/tls"
	"fmt"
	"io"
	"net"
	"path/filepath"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestAutomaticFirstConnectionEncryptsWithoutApproval(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	id, err := a.manager.DeviceFor(b.self.ID)
	if err != nil || id != b.manager.Identity.ID {
		t.Fatalf("first connection required approval: %v", err)
	}
	if !b.manager.Trusted(a.manager.Identity.ID) || session(a.manager, "compare") != nil || session(b.manager, "compare") != nil {
		t.Fatal("automatic key exchange did not finish without an approval session")
	}
	raw, err := net.DialTimeout("tcp", b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	capture := &capturedConn{Conn: raw}
	conn := tls.Client(capture, a.manager.tlsConfig(AutoProtocol, id))
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	if err = conn.Handshake(); err != nil {
		t.Fatal(err)
	}
	if _, _, err = a.manager.automaticExchange(conn, b.self.ID, true, false); err != nil {
		t.Fatal(err)
	}
	incoming := <-b.data
	defer incoming.Close()
	_ = incoming.SetDeadline(time.Now().Add(time.Second))
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	secret := []byte("PRIVATE-LYMORA-DIRECT-MESSAGE")
	if _, err = conn.Write(secret); err != nil {
		t.Fatal(err)
	}
	got := make([]byte, len(secret))
	if _, err = io.ReadFull(incoming, got); err != nil || !bytes.Equal(got, secret) {
		t.Fatal("automatic encrypted message did not arrive")
	}
	capture.mu.Lock()
	exposed := bytes.Contains(capture.written.Bytes(), secret)
	capture.mu.Unlock()
	if exposed || conn.ConnectionState().Version != tls.VersionTLS13 {
		t.Fatal("message encryption was removed")
	}
	loaded, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil })
	if err != nil {
		t.Fatal(err)
	}
	defer loaded.Close()
	if !loaded.Trusted(id) {
		t.Fatal("automatically saved key was not retained across restart")
	}
}

func TestAutomaticConnectionsKeepBlockingAndKeyContinuity(t *testing.T) {
	a, b, other := newFixture(t), newFixture(t), newFixture(t)
	if _, err := a.manager.DeviceFor(b.self.ID); err != nil {
		t.Fatal(err)
	}
	if conn, err := a.manager.Dial(b.self.ID, other.self.ID, time.Second); err == nil {
		_ = conn.Close()
		t.Fatal("automatic connection replaced a pinned key")
	}
	if err := a.manager.Revoke(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := a.manager.DeviceFor(b.self.ID); err == nil {
		t.Fatal("sending silently unblocked a device")
	}
	if conn, err := b.manager.Dial(a.self.ID, a.self.ID, time.Second); err == nil {
		_ = conn.Close()
		t.Fatal("blocked inbound device connected automatically")
	}
	if err := a.manager.Unblock(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	conn, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second)
	if err != nil {
		t.Fatal("unblock required fresh device approval:", err)
	}
	_ = conn.Close()
	if err := a.manager.Forget(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if a.manager.Trusted(b.manager.Identity.ID) || a.manager.Unblock(b.manager.Identity.ID) == nil {
		t.Fatal("reset restored the old key")
	}
}

func TestAutomaticGroupMemberLearningRequiresTheSignedKey(t *testing.T) {
	a, b, c, other := newFixture(t), newFixture(t), newFixture(t), newFixture(t)
	g := domain.Group{OwnerID: a.self.ID, Members: []domain.GroupMember{{ID: a.self.ID}, {ID: b.self.ID}, {ID: c.self.ID}}}
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.GroupReady(g); err != nil {
		t.Fatal("group required manual approval of every device:", err)
	}
	if _, err := other.manager.learnExpectedDevice(c.self.ID, a.manager.Identity.ID); err == nil || other.manager.Trusted(c.manager.Identity.ID) {
		t.Fatal("a different key was saved despite the signed member identity")
	}
}

func TestAutomaticInvalidHelloDoesNotSaveAKey(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	conn, err := a.manager.client(b.self.ID, AutoProtocol, "", time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	if err := writeControl(conn, automaticHello{hello: hello{Version: 999, Port: a.self.TCPPort}}); err != nil {
		t.Fatal(err)
	}
	var response automaticHello
	if readControl(conn, &response) == nil {
		t.Fatal("invalid automatic handshake was accepted")
	}
	if b.manager.Trusted(a.manager.Identity.ID) || a.manager.Trusted(b.manager.Identity.ID) {
		t.Fatal("an invalid handshake saved a device key")
	}
}

func TestAutomaticSimultaneousFirstConnections(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	results := make(chan error, 2)
	for _, row := range []struct{ local, remote *fixture }{{a, b}, {b, a}} {
		go func() {
			id, err := row.local.manager.DeviceFor(row.remote.self.ID)
			if err == nil && id != row.remote.manager.Identity.ID {
				err = fmt.Errorf("wrong device key learned")
			}
			results <- err
		}()
	}
	for range 2 {
		select {
		case err := <-results:
			if err != nil {
				t.Fatal(err)
			}
		case <-time.After(4 * time.Second):
			t.Fatal("simultaneous first connections stalled")
		}
	}
}
