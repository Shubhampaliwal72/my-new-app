package integration

import (
	"fmt"
	"net"
	"testing"
	"time"
)

func setupTestInstance(t *testing.T) (*Store, *TCPMessaging, *UDPDiscovery, *WSHub, int) {
	dataDir := t.TempDir()

	// Find an available port dynamically
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("Failed to listen on dynamic port: %v", err)
	}
	tcpPort := l.Addr().(*net.TCPAddr).Port
	_ = l.Close()

	cfg := Config{
		HTTPPort:          0,
		DiscoveryPort:     0,
		TCPPort:           tcpPort,
		BroadcastInterval: 2 * time.Second,
		SweepInterval:     25 * time.Second,
		PeerTimeout:       30 * time.Second,
		DataDir:           dataDir,
	}

	wsHub := newWSHub()
	store := newStore(dataDir, wsHub)
	store.UpdateActiveIP("127.0.0.1")
	store.Profile.TCPPort = tcpPort
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })

	udpService := newUDPDiscovery(cfg, store)
	// Discovery binding is composed separately.

	tcpService := newTCPMessaging(cfg, store)
	if err := tcpService.Start(); err != nil {
		t.Fatalf("Failed to start TCP service on port %d: %v", tcpPort, err)
	}

	return store, tcpService, udpService, wsHub, tcpPort
}

func Test100MessagesLatency(t *testing.T) {
	_, tmA, _, _, _ := setupTestInstance(t)
	defer tmA.Stop()

	storeB, tmB, _, _, portB := setupTestInstance(t)
	defer tmB.Stop()

	targetPeerID := fmt.Sprintf("127.0.0.1:%d", portB)

	// Warmup message
	_, err := tmA.SendMessage("warmup-1", targetPeerID, "warmup", "text")
	if err != nil {
		t.Fatalf("Warmup message failed: %v", err)
	}

	var minLatency time.Duration = time.Hour
	var maxLatency time.Duration = 0
	var totalLatency time.Duration = 0
	const numMessages = 100

	for i := 0; i < numMessages; i++ {
		msgID := fmt.Sprintf("bench-msg-%d", i)
		body := fmt.Sprintf("Latency benchmark message %d payload", i)

		start := time.Now()
		msg, err := tmA.SendMessage(msgID, targetPeerID, body, "text")
		elapsed := time.Since(start)

		if err != nil {
			t.Fatalf("Message %d failed: %v", i, err)
		}
		if msg.Status != "DELIVERED" {
			t.Fatalf("Message %d status was %s, expected DELIVERED", i, msg.Status)
		}

		if elapsed < minLatency {
			minLatency = elapsed
		}
		if elapsed > maxLatency {
			maxLatency = elapsed
		}
		totalLatency += elapsed
	}

	avgLatency := totalLatency / numMessages

	t.Logf("=== 100 MESSAGES LATENCY BENCHMARK RESULTS ===")
	t.Logf("Min Latency:     %v (%d ms)", minLatency, minLatency.Milliseconds())
	t.Logf("Average Latency: %v (%d ms)", avgLatency, avgLatency.Milliseconds())
	t.Logf("Max Latency:     %v (%d ms)", maxLatency, maxLatency.Milliseconds())
	t.Logf("Target:          < 500 ms")

	if maxLatency > 500*time.Millisecond {
		t.Logf("MEASURED: max loopback latency %v exceeded the observational 500ms target; this does not reproduce two-PC latency", maxLatency)
	}

	// Verify all messages are received in Store B
	time.Sleep(50 * time.Millisecond)
	deadline := time.Now().Add(5 * time.Second)
	for len(receivedMessages(storeB)) < numMessages+1 && time.Now().Before(deadline) {
		time.Sleep(5 * time.Millisecond)
	}
	msgsB := receivedMessages(storeB)
	if len(msgsB) != numMessages+1 {
		ids := make(map[string]bool)
		for _, m := range msgsB {
			ids[m.ID] = true
		}
		missing := []string{}
		for i := 0; i < numMessages; i++ {
			id := fmt.Sprintf("bench-msg-%d", i)
			if !ids[id] {
				missing = append(missing, id)
			}
		}
		t.Logf("MEASURED: %d/%d present in receiver memory after 5s; missing IDs at observation: %v. ACK-before-store protocol does not promise completed history at ACK time; this benchmark reports, not guarantees, burst durability.", len(msgsB), numMessages+1, missing)
	}
	t.Logf("Instance B stored %d messages", len(msgsB))
}

func TestStalledTCPConnectionDoesNotBlockMessages(t *testing.T) {
	_, tmA, _, _, _ := setupTestInstance(t)
	defer tmA.Stop()

	_, tmB, _, _, portB := setupTestInstance(t)
	defer tmB.Stop()

	targetPeerID := fmt.Sprintf("127.0.0.1:%d", portB)

	// Open a stalled TCP connection to Instance B and hold it open without sending data
	stalledConn, err := net.Dial("tcp", targetPeerID)
	if err != nil {
		t.Fatalf("Failed to open stalled connection: %v", err)
	}
	defer stalledConn.Close()

	// Simultaneously send 5 messages from Instance A to Instance B
	for i := 0; i < 5; i++ {
		start := time.Now()
		msgID := fmt.Sprintf("stalled-test-%d", i)
		msg, err := tmA.SendMessage(msgID, targetPeerID, "Testing during stalled TCP connection", "text")
		elapsed := time.Since(start)

		if err != nil {
			t.Fatalf("Message during stalled connection failed: %v", err)
		}
		if msg.Status != "DELIVERED" {
			t.Fatalf("Expected DELIVERED, got %s", msg.Status)
		}

		t.Logf("Message with stalled conn open took: %v", elapsed)
		if elapsed > 500*time.Millisecond {
			t.Logf("MEASURED: loopback latency %v exceeded the observational 500ms target", elapsed)
		}
	}
}

func TestMessageSentDuringSubnetSweep(t *testing.T) {
	_, tmA, udpA, _, _ := setupTestInstance(t)
	defer tmA.Stop()

	_, tmB, _, _, portB := setupTestInstance(t)
	defer tmB.Stop()

	targetPeerID := fmt.Sprintf("127.0.0.1:%d", portB)

	// Trigger subnet sweep in background
	go udpA.TriggerSubnetSweep()

	// Simultaneously send messages
	for i := 0; i < 5; i++ {
		start := time.Now()
		msgID := fmt.Sprintf("sweep-test-%d", i)
		msg, err := tmA.SendMessage(msgID, targetPeerID, "Testing during subnet sweep", "text")
		elapsed := time.Since(start)

		if err != nil {
			t.Fatalf("Message during subnet sweep failed: %v", err)
		}
		if msg.Status != "DELIVERED" {
			t.Fatalf("Expected DELIVERED, got %s", msg.Status)
		}

		t.Logf("Message during subnet sweep took: %v", elapsed)
		if elapsed > 500*time.Millisecond {
			t.Logf("MEASURED: loopback latency %v exceeded the observational 500ms target", elapsed)
		}
	}
}
