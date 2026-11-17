package bridge_test

import (
	"bytes"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"io"
	"net"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/security"
)

type endpoint struct {
	manager  *security.Manager
	peer     *domain.Peer
	key      ed25519.PrivateKey
	incoming chan net.Conn
}

func newEndpoint(t *testing.T) *endpoint {
	t.Helper()
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	identity, err := security.NewIdentity(key.Seed())
	if err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	peer := &domain.Peer{DeviceID: identity.ID, ID: listener.Addr().String(), DisplayName: "Disposable", IPAddress: "127.0.0.1", TCPPort: listener.Addr().(*net.TCPAddr).Port}
	manager, err := security.New(identity, t.TempDir(), func() *domain.Peer { return peer }, func() []*domain.Peer { return nil })
	if err != nil {
		_ = listener.Close()
		t.Fatal(err)
	}
	e := &endpoint{manager: manager, peer: peer, key: key, incoming: make(chan net.Conn, 8)}
	done := make(chan struct{})
	var workers sync.WaitGroup
	go func() {
		defer close(done)
		for {
			raw, err := listener.Accept()
			if err != nil {
				return
			}
			workers.Add(1)
			go func() {
				defer workers.Done()
				conn, err := manager.Accept(raw)
				if err != nil {
					_ = raw.Close()
					return
				}
				e.incoming <- conn
			}()
		}
	}()
	t.Cleanup(func() {
		_ = listener.Close()
		<-done
		manager.Close()
		workers.Wait()
	})
	return e
}

func await(t *testing.T, condition func() bool) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for !condition() {
		if time.Now().After(deadline) {
			t.Fatal("fixture pairing timeout")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

type sessionView struct {
	ID         string `json:"id"`
	Comparison string `json:"comparison"`
	State      string `json:"state"`
}

func comparison(t *testing.T, e *endpoint) *sessionView {
	t.Helper()
	// Existing handler called directly; no local HTTP service is started.
	recorder := httptest.NewRecorder()
	e.manager.ServeHTTP(recorder, httptest.NewRequest("GET", "/fixture", nil))
	var result struct {
		Sessions []sessionView `json:"sessions"`
	}
	if err := json.Unmarshal(recorder.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	for _, session := range result.Sessions {
		if session.State == "compare" {
			return &session
		}
	}
	return nil
}

func pairEndpoints(t *testing.T, a, b *endpoint) {
	t.Helper()
	if err := a.manager.StartPair(b.peer.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return comparison(t, a) != nil && comparison(t, b) != nil })
	as, bs := comparison(t, a), comparison(t, b)
	if as.Comparison != bs.Comparison {
		t.Fatal("comparison mismatch")
	}
	if err := a.manager.Confirm(as.ID, b.peer.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.Confirm(bs.ID, a.peer.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return a.manager.Trusted(b.peer.DeviceID) && b.manager.Trusted(a.peer.DeviceID) })
}

func TestMLSBytesOverExistingPairedTLSAndSignedMembership(t *testing.T) {
	h := start(t, t.TempDir())
	makePair(t, h)
	a, b := newEndpoint(t), newEndpoint(t)
	if _, err := a.manager.Dial(b.peer.ID, b.peer.ID, time.Second); err == nil {
		t.Fatal("unpaired TLS admitted")
	}
	pairEndpoints(t, a, b)
	group := domain.Group{ID: "0123456789abcdef0123456789abcdef", Name: "Synthetic MLS transport probe", OwnerID: a.peer.ID, Revision: 1, CreatedAt: 1, Members: []domain.GroupMember{{ID: a.peer.ID, DisplayName: "Owner"}, {ID: b.peer.ID, DisplayName: "Member"}}}
	if err := a.manager.SignGroup(&group, a.peer.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.ValidateGroup(group); err != nil {
		t.Fatal(err)
	}
	invalid := domain.CopyGroup(group)
	invalid.Revision++
	if b.manager.ValidateGroup(invalid) == nil {
		t.Fatal("unsigned revision admitted")
	}

	// Certification feasibility only: fixture identity signs a fresh MLS leaf key.
	// This is not a production credential protocol, enrollment API or accepted trust record.
	pub := h.call(t, "public-key", "alice", nil, true)
	var leaf []byte
	if err := json.Unmarshal(pub["publicKey"], &leaf); err != nil {
		t.Fatal(err)
	}
	attestation := append([]byte("s04-research-leaf-only\x00"), leaf...)
	proof := ed25519.Sign(a.key, attestation)
	identityKey := a.key.Public().(ed25519.PublicKey)
	if security.DeviceID(identityKey) != a.peer.DeviceID || !b.manager.Trusted(a.peer.DeviceID) || !ed25519.Verify(identityKey, attestation, proof) {
		t.Fatal("fixture leaf binding failed")
	}
	changed := bytes.Clone(attestation)
	changed[len(changed)-1] ^= 1
	if ed25519.Verify(identityKey, changed, proof) {
		t.Fatal("replacement leaf passed proof")
	}

	outgoing, err := a.manager.Dial(b.peer.ID, b.peer.ID, 3*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	defer outgoing.Close()
	var incoming net.Conn
	select {
	case incoming = <-b.incoming:
	case <-time.After(3 * time.Second):
		t.Fatal("no authenticated TLS data channel")
	}
	defer incoming.Close()
	frame := domain.MessagePayload{DeviceID: a.peer.DeviceID, TargetDeviceID: b.peer.DeviceID, ProtocolVersion: 3, TCPPort: a.peer.TCPPort}
	if err := b.manager.CheckIncoming(incoming, &frame); err != nil {
		t.Fatal(err)
	}
	envelope := domain.GroupEnvelope{GroupID: group.ID, Revision: group.Revision, ActorID: a.peer.ID, RecipientID: b.peer.ID}
	if err := b.manager.GroupActor(group, envelope, a.peer.DeviceID); err != nil {
		t.Fatal(err)
	}

	wire := h.call(t, "send", "alice", map[string]any{"text": "opaque MLS payload over production TLS API"}, true)["wire"]
	var ciphertext []byte
	if err := json.Unmarshal(wire, &ciphertext); err != nil {
		t.Fatal(err)
	}
	_ = outgoing.SetDeadline(time.Now().Add(3 * time.Second))
	_ = incoming.SetDeadline(time.Now().Add(3 * time.Second))
	sent := make(chan error, 1)
	go func() { _, err := outgoing.Write(ciphertext); sent <- err }()
	received := make([]byte, len(ciphertext))
	if _, err := io.ReadFull(incoming, received); err != nil {
		t.Fatal(err)
	}
	if err := <-sent; err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(received, ciphertext) {
		t.Fatal("transport changed MLS bytes")
	}
	array := make([]int, len(received))
	for i, value := range received {
		array[i] = int(value)
	}
	h.call(t, "receive", "bob", map[string]any{"wire": array}, true)
	if err := b.manager.Revoke(a.peer.DeviceID); err != nil {
		t.Fatal(err)
	}
	if b.manager.CheckIncoming(incoming, &frame) == nil {
		t.Fatal("revoked outer identity admitted")
	}
	// We do not register an MLS handler or change any production envelope/parser.
}
