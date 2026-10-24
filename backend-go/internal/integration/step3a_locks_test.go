package integration

import (
	"bufio"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/transport"
	"net"
	"testing"
	"time"
)

func Test3AHeartbeatSecondFailureReleasesConnection(t *testing.T) {
	local, remote := net.Pipe()
	remote.Close()
	pc := &PooledConn{Conn: local, Reader: bufio.NewReader(local), IsAlive: true, MissedPings: 1, LastUsedAt: time.Now().Add(-time.Hour), TargetAddr: "dead"}
	repo := &memoryRepository{}
	service := transport.New(Config{}, repo, newDiagnosticLog())
	pool := &PeerConnectionPool{Tm: service, Conns: map[string]*PooledConn{"dead": pc}, StopCh: make(chan struct{})}
	service.Pool = pool
	pool.CheckHeartbeats()
	deadline := time.Now().Add(300 * time.Millisecond)
	for time.Now().Before(deadline) {
		if pc.Mu.TryLock() {
			dead := !pc.IsAlive
			pc.Mu.Unlock()
			if dead {
				return
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("a: second missed heartbeat retained the connection mutex (self-deadlock)")
}

type blockingRemoval struct {
	entered chan struct{}
	release chan struct{}
}

func (p *blockingRemoval) Remove(string) {
	select {
	case p.entered <- struct{}{}:
	default:
	}
	<-p.release
}
func (*blockingRemoval) ResetAll()              {}
func (*blockingRemoval) Prewarm(string, string) {}
func Test3APruneReleasesStoreBeforeSocketCleanup(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	pool := &blockingRemoval{entered: make(chan struct{}, 1), release: make(chan struct{})}
	store.Pool = pool
	store.UpsertPeer(&Peer{ID: "old", IPAddress: "192.0.2.2", Status: domain.Online, LastSeenEpochMs: 1})
	done := make(chan struct{})
	go func() { store.PruneStalePeers(time.Second); close(done) }()
	<-pool.entered
	defer func() { close(pool.release); <-done }()
	registered := make(chan struct{})
	go func() { store.UpsertPeer(&Peer{ID: "new", Status: domain.Online}); close(registered) }()
	select {
	case <-registered:
	case <-time.After(200 * time.Millisecond):
		t.Fatal("b: blocked pool cleanup also blocked new peer registration")
	}
}
func Test3ARetryAdoptionKeepsSocketOpen(t *testing.T) {
	_, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	_, receiver, _, _, port := setupTestInstance(t)
	defer receiver.Stop()
	target := fmt.Sprintf("127.0.0.1:%d", port)
	dead, other := net.Pipe()
	dead.Close()
	other.Close()
	sender.Pool.Conns[target] = &PooledConn{PeerID: target, TargetAddr: target, Conn: dead, Reader: bufio.NewReader(dead), IsAlive: true, CreatedAt: time.Now()}
	for i := 0; i < 2; i++ {
		msg := &MessagePayload{ID: fmt.Sprintf("adopt-%d", i), Type: "text", From: "sender", To: target, TargetPeerID: target, Body: fmt.Sprint(i), Timestamp: time.Now().UnixMilli()}
		if err := sender.AttemptDirectSend(msg); err != nil {
			t.Fatal(err)
		}
	}
	if got := sender.Pool.RetriesPerformed.Load(); got != 1 {
		t.Fatalf("d: adopted connection was not reusable: fresh retries=%d, want 1", got)
	}
}
