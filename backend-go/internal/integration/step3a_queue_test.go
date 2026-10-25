package integration

import (
	"bufio"
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/messaging"
	"net"
	"testing"
	"time"
)

type blockedOutboxSender struct {
	entered chan struct{}
	release chan struct{}
}

func (b *blockedOutboxSender) AttemptDirectSend(*MessagePayload) error {
	close(b.entered)
	<-b.release
	return nil
}

// The corrected scanner must enqueue instead of invoking AttemptDirectSend.
func (b *blockedOutboxSender) EnqueueMessage(*MessagePayload, *diagnostics.Trace) bool { return true }

func Test3AOutboxScanNeverWaitsForNetwork(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	store.UpsertPeer(&Peer{ID: "peer", Status: "ONLINE", IPAddress: "192.0.2.1"})
	store.AddMessage("peer", &MessagePayload{ID: "outbox-lock", TargetPeerID: "peer", Outgoing: true, Status: "SENDING", CreatedAt: time.Now().UnixMilli()})
	sender := &blockedOutboxSender{make(chan struct{}), make(chan struct{})}
	defer close(sender.release)
	outbox := &OutboxService{Store: store, TcpService: sender, Publisher: store.WSHub, Policy: messaging.FixedBackoff{}}
	done := make(chan struct{})
	go func() { outbox.ProcessOutbox(); close(done) }()
	select {
	case <-done:
	case <-time.After(100 * time.Millisecond):
		t.Fatal("g: outbox scan waited across a network attempt instead of queueing it")
	}
}

func Test3APeerLaneIsolation(t *testing.T) {
	store, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	receiver, other, _, _, port := setupTestInstance(t)
	defer other.Stop()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	closed := make(chan struct{})
	entered := make(chan struct{}, 1)
	defer close(closed)
	go func() {
		for {
			c, e := listener.Accept()
			if e != nil {
				return
			}
			go func() {
				defer c.Close()
				bufio.NewReader(c).ReadBytes('\n')
				select {
				case entered <- struct{}{}:
				default:
				}
				<-closed
			}()
		}
	}()
	blocked := listener.Addr().String()
	healthy := fmt.Sprintf("127.0.0.1:%d", port)
	for _, target := range []string{blocked, healthy} {
		host, p, _ := net.SplitHostPort(target)
		var n int
		fmt.Sscan(p, &n)
		store.UpsertPeer(&Peer{ID: target, IPAddress: host, TCPPort: n, Status: "ONLINE"})
	}
	store.AddMessage(blocked, &MessagePayload{ID: blocked, TargetPeerID: blocked, To: blocked, Type: "text", Body: "isolation", Outgoing: true, Status: "SENDING", CreatedAt: time.Now().UnixMilli()})
	go sender.Outbox.ProcessOutbox()
	select {
	case <-entered:
	case <-time.After(time.Second):
		t.Fatal("stall fixture was not entered")
	}
	store.AddMessage(healthy, &MessagePayload{ID: healthy, TargetPeerID: healthy, To: healthy, Type: "text", Body: "isolation", Outgoing: true, Status: "SENDING", CreatedAt: time.Now().UnixMilli()})
	go sender.Outbox.ProcessOutbox()
	deadline := time.Now().Add(300 * time.Millisecond)
	for time.Now().Before(deadline) {
		receiver.Mu.RLock()
		found := false
		for _, list := range receiver.Messages {
			for _, m := range list {
				found = found || m.ID == healthy
			}
		}
		receiver.Mu.RUnlock()
		if found {
			return
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("g: healthy peer delivery waited behind another peer's stalled ACK")
}
