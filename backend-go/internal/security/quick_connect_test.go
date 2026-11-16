package security

import (
	"bytes"
	"crypto/tls"
	"encoding/json"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func connectionAction(t *testing.T, m *Manager, values map[string]string) int {
	t.Helper()
	body, err := json.Marshal(values)
	if err != nil {
		t.Fatal(err)
	}
	response := httptest.NewRecorder()
	m.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/api/security", bytes.NewReader(body)))
	return response.Code
}

func TestQuickConnectRequiresRecipientAcceptanceThenRetainsPinnedTLS(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if connectionAction(t, a.manager, map[string]string{"action": "connect", "target": b.self.ID}) != http.StatusOK {
		t.Fatal("Connect action failed")
	}
	await(t, func() bool { return session(a.manager, "compare") != nil && session(b.manager, "compare") != nil })
	if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("a connection request automatically trusted an unknown recipient")
	}
	if conn, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second); err == nil {
		_ = conn.Close()
		t.Fatal("messaging allowed before recipient acceptance")
	}
	request := session(b.manager, "compare")
	if err := a.manager.Confirm(request.ID, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if connectionAction(t, b.manager, map[string]string{"action": "accept", "id": request.ID, "link": a.self.ID}) != http.StatusOK {
		t.Fatal("Accept action failed")
	}
	await(t, func() bool { return session(a.manager, "paired") != nil && session(b.manager, "paired") != nil })
	outgoing, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer outgoing.Close()
	var incoming net.Conn
	select {
	case incoming = <-b.data:
	case <-time.After(time.Second):
		t.Fatal("accepted connection was not admitted")
	}
	defer incoming.Close()
	_ = outgoing.SetDeadline(time.Now().Add(time.Second))
	_ = incoming.SetDeadline(time.Now().Add(time.Second))
	if outgoing.(*guardedConn).Conn.(*tls.Conn).ConnectionState().Version != tls.VersionTLS13 {
		t.Fatal("quick connection disabled TLS 1.3")
	}
	if _, err = outgoing.Write([]byte("hello")); err != nil {
		t.Fatal(err)
	}
	data := make([]byte, 5)
	if _, err = io.ReadFull(incoming, data); err != nil || string(data) != "hello" {
		t.Fatalf("encrypted exchange failed: %q %v", data, err)
	}
	for _, row := range []struct{ local, remote *fixture }{{a, b}, {b, a}} {
		loaded, err := New(row.local.manager.Identity, filepath.Dir(row.local.manager.path), func() *domain.Peer { return row.local.self }, func() []*domain.Peer { return nil })
		if err != nil {
			t.Fatal(err)
		}
		if !loaded.Trusted(row.remote.manager.Identity.ID) {
			t.Fatal("acceptance was not retained for the next launch")
		}
		loaded.Close()
	}
	if err := b.manager.Revoke(a.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if _, err = incoming.Write([]byte("revoked")); err == nil {
		t.Fatal("disconnected device retained access")
	}
}

func TestQuickConnectDeclineAndDuplicateClicksDoNotCreateTrust(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	for range 2 {
		if err := a.manager.StartConnect(b.self.ID); err != nil {
			t.Fatal(err)
		}
	}
	await(t, func() bool { return session(a.manager, "compare") != nil && session(b.manager, "compare") != nil })
	a.manager.mu.Lock()
	count := len(a.manager.sessions)
	a.manager.mu.Unlock()
	if count != 1 {
		t.Fatal("duplicate Connect click created multiple requests")
	}
	request := session(b.manager, "compare")
	if connectionAction(t, b.manager, map[string]string{"action": "cancel", "id": request.ID}) != http.StatusOK {
		t.Fatal("Decline action failed")
	}
	await(t, func() bool { return session(a.manager, "failed") != nil })
	if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("declined request created trust")
	}
}

func TestQuickConnectCannotReplaceExistingKeyAtSameAddress(t *testing.T) {
	a, b, impostor := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	// A new key advertises the same listening address as an existing contact.
	impostor.self.TCPPort = a.self.TCPPort
	if err := impostor.manager.StartConnect(b.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(b.manager, "compare") != nil })
	request := session(b.manager, "compare")
	if connectionAction(t, b.manager, map[string]string{"action": "accept", "id": request.ID, "link": a.self.ID}) != http.StatusBadRequest {
		t.Fatal("quick acceptance replaced a saved device key")
	}
	if !b.manager.Trusted(a.manager.Identity.ID) || b.manager.Trusted(impostor.manager.Identity.ID) {
		t.Fatal("existing contact trust was changed")
	}
}
