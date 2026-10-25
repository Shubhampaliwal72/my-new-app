package integration

import (
	"fmt"
	"net"
	"sync/atomic"
	"testing"
	"time"
)

// A real backend behind a proxy that consumes writes without RST or replies.
// Registration must remain independent of heartbeat/eviction on that old socket.
func Test3ASilentPoolDeathDoesNotBlockNewPeer(t *testing.T) {
	store, a, udp, _, _ := setupTestInstance(t)
	defer a.Stop()
	_, b, _, _, bport := setupTestInstance(t)
	defer b.Stop()
	proxy, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer proxy.Close()
	var stalled atomic.Bool
	done := make(chan struct{})
	defer close(done)
	go func() {
		for {
			client, err := proxy.Accept()
			if err != nil {
				return
			}
			go func() {
				defer client.Close()
				remote, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", bport))
				if err != nil {
					return
				}
				defer remote.Close()
				go func() {
					buffer := make([]byte, 4096)
					for {
						n, e := remote.Read(buffer)
						if e != nil {
							return
						}
						if !stalled.Load() {
							client.Write(buffer[:n])
						}
					}
				}()
				buffer := make([]byte, 4096)
				for {
					n, e := client.Read(buffer)
					if e != nil {
						return
					}
					if !stalled.Load() {
						remote.Write(buffer[:n])
					}
					select {
					case <-done:
						return
					default:
					}
				}
			}()
		}
	}()
	target := proxy.Addr().String()
	_, portValue, _ := net.SplitHostPort(target)
	var port int
	fmt.Sscan(portValue, &port)
	store.UpsertPeer(&Peer{ID: target, IPAddress: "127.0.0.1", TCPPort: port, Status: "ONLINE", LastSeenEpochMs: time.Now().UnixMilli()})
	if _, err := a.SendMessage("stall-warmup", target, "warmup", "text"); err != nil {
		t.Fatal(err)
	}
	a.Pool.Mu.RLock()
	pc := a.Pool.Conns[target]
	a.Pool.Mu.RUnlock()
	pc.Mu.Lock()
	pc.LastUsedAt = time.Now().Add(-20 * time.Second)
	pc.MissedPings = 1
	pc.Mu.Unlock()
	stalled.Store(true)
	a.Pool.CheckHeartbeats()
	deadline := time.Now().Add(time.Second)
	busy := false
	for time.Now().Before(deadline) {
		if !pc.Mu.TryLock() {
			busy = true
			break
		}
		pc.Mu.Unlock()
		time.Sleep(time.Millisecond)
	}
	if !busy {
		t.Fatal("heartbeat never entered the stalled proxy transaction")
	}
	store.UpsertPeer(&Peer{ID: target, IPAddress: "127.0.0.1", TCPPort: port, Status: "ONLINE", LastSeenEpochMs: 1})
	pruneDone := make(chan struct{})
	go func() { store.PruneStalePeers(time.Millisecond); close(pruneDone) }()
	// Let pruning enter eviction; this is not the assertion's timing window.
	time.Sleep(20 * time.Millisecond)
	registered := make(chan struct{})
	start := time.Now()
	go func() {
		udp.HandleIncomingPacket([]byte(`{"id":"new-after-idle","type":"REPLY","status":"ONLINE","advertisedIp":"192.0.2.77","tcpPort":8889,"displayName":"New peer"}`), "192.0.2.77")
		close(registered)
	}()
	select {
	case <-registered:
	case <-time.After(time.Second):
		t.Fatal("new UDP peer registration waited on a silently stalled pooled connection")
	}
	found := false
	for _, p := range store.GetAllPeers() {
		found = found || p.ID == "192.0.2.77:8889"
	}
	if !found {
		t.Fatal("new peer absent")
	}
	t.Logf("MEASURED: new peer registered in %v while old connection awaited heartbeat timeout", time.Since(start))
	pc.Conn.Close()
	select {
	case <-pruneDone:
	case <-time.After(3 * time.Second):
		t.Fatal("eviction did not finish after socket close")
	}
}
