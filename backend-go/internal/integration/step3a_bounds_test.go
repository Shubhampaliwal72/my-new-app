package integration

import (
	"bufio"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/messaging"
	"net"
	"testing"
	"time"
)

type blockedDispatchSender struct {
	*messaging.Service
	release chan struct{}
}

func (b *blockedDispatchSender) SendDirect(string, string, string, string, time.Time, *diagnostics.Trace) (*MessagePayload, error) {
	<-b.release
	return nil, nil
}
func Test3ADispatcherResultHasDeadline(t *testing.T) {
	_, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	release := make(chan struct{})
	defer close(release)
	sender.Transport.Sender = &blockedDispatchSender{sender.Service, release}
	done := make(chan error, 1)
	go func() {
		_, err := sender.Transport.DispatchMessage("bounded", "peer", "test", "text", time.Now(), sender.Diagnostics.Begin("bounded", "message", "sender", "TCP", "peer"))
		done <- err
	}()
	select {
	case err := <-done:
		if err == nil {
			t.Fatal("expected bounded delivery-result error")
		}
	case <-time.After(4500 * time.Millisecond):
		t.Fatal("dispatcher result wait exceeded its four-second deadline")
	}
}
func Test3ABusyMessageSocketDropsTypingWithoutWaiting(t *testing.T) {
	_, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	local, remote := net.Pipe()
	defer remote.Close()
	defer local.Close()
	pc := &PooledConn{Conn: local, Reader: bufio.NewReader(local), IsAlive: true}
	pc.Mu.Lock()
	defer pc.Mu.Unlock()
	sender.Pool.Mu.Lock()
	sender.Pool.Conns["peer"] = pc
	sender.Pool.Mu.Unlock()
	done := make(chan struct{})
	go func() {
		sender.Transport.SendTypingDirect("peer", []byte("typing\n"), &MessagePayload{Type: "TYPING", TargetPeerID: "peer"})
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(100 * time.Millisecond):
		t.Fatal("typing waited on the busy message transaction mutex")
	}
}
