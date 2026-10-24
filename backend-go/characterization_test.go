package main

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func receivedMessages(store *Store) []*MessagePayload {
	store.mu.RLock()
	defer store.mu.RUnlock()
	result := []*MessagePayload{}
	for _, list := range store.messages {
		for _, m := range list {
			if m != nil && !m.Outgoing {
				copy := *m
				result = append(result, &copy)
			}
		}
	}
	return result
}
func awaitReceivedMessages(t *testing.T, store *Store, id string) []*MessagePayload {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		list := receivedMessages(store)
		for _, m := range list {
			if m.ID == id {
				return list
			}
		}
		time.Sleep(5 * time.Millisecond)
	}
	t.Fatalf("receiver never stored message %s", id)
	return nil
}
func subscribeTestHub(t *testing.T, h *WSHub, topic string) *WSClient {
	t.Helper()
	c := &WSClient{sendCh: make(chan wsDiagnosticFrame, 256), subs: map[string]bool{topic: true}}
	h.register <- c
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		h.mu.RLock()
		found := h.clients[c]
		h.mu.RUnlock()
		if found {
			return c
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatal("hub registration timed out")
	return nil
}
func TestCharacterizationDiscoveryMutualHelloReply(t *testing.T) {
	// Bind loopback only. Do not call Start(), which would broadcast/sweep the real LAN.
	socketA, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer socketA.Close()
	socketB, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.ParseIP("127.0.0.1")})
	if err != nil {
		t.Fatal(err)
	}
	defer socketB.Close()
	a := newStore(t.TempDir(), newWSHub())
	b := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(a.persistenceWriter); stopTestPersistence(b.persistenceWriter) })
	a.profile.TCPPort = 32101
	b.profile.TCPPort = 32102
	a.updateActiveIP("127.0.0.1")
	b.updateActiveIP("127.0.0.1")
	ua := newUDPDiscovery(Config{TCPPort: 32101, DiscoveryPort: socketB.LocalAddr().(*net.UDPAddr).Port}, a)
	ua.conn = socketA
	ub := newUDPDiscovery(Config{TCPPort: 32102, DiscoveryPort: socketA.LocalAddr().(*net.UDPAddr).Port}, b)
	ub.conn = socketB
	hello, _ := json.Marshal(PresencePacket{ID: b.instanceID, DisplayName: "B", TCPPort: 32102, Type: "HELLO", Status: "ONLINE", AdvertisedIP: "127.0.0.1"})
	ua.handleIncomingPacket(hello, "127.0.0.1")
	buf := make([]byte, 4096)
	socketB.SetReadDeadline(time.Now().Add(time.Second))
	n, _, err := socketB.ReadFromUDP(buf)
	if err != nil {
		t.Fatal(err)
	}
	var reply PresencePacket
	if err = json.Unmarshal(buf[:n], &reply); err != nil || reply.Type != "REPLY" {
		t.Fatalf("expected direct REPLY, got %s (%v)", buf[:n], err)
	}
	ub.handleIncomingPacket(buf[:n], "127.0.0.1")
	if a.peers["127.0.0.1:32102"] == nil || b.peers["127.0.0.1:32101"] == nil {
		t.Fatal("mutual peer registration failed")
	}
	sent := ub.packetsSent.Load()
	ub.handleIncomingPacket(buf[:n], "127.0.0.1")
	if ub.packetsSent.Load() != sent {
		t.Fatal("REPLY caused a reply loop")
	}
	first := ua.packetsSent.Load()
	ua.handleIncomingPacket(hello, "127.0.0.1")
	if ua.packetsSent.Load() != first {
		t.Fatal("HELLO reply rate limit changed")
	}
	self, _ := json.Marshal(PresencePacket{ID: a.instanceID, Type: "HELLO", TCPPort: 32101})
	ua.handleIncomingPacket(self, "127.0.0.1")
	if len(a.peers) != 1 {
		t.Fatal("self announcement was learned")
	}
	t.Log("MEASURED: HELLO -> direct REPLY -> both stores know peer; no REPLY loop; self filtering and reply rate limit preserved (loopback)")
}
func TestCharacterizationTypingACKAndNoHistory(t *testing.T) {
	store, tm, _, hub, port := setupTestInstance(t)
	defer tm.Stop()
	client := subscribeTestHub(t, hub, "/topic/typing")
	conn, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(3 * time.Second))
	reader := bufio.NewReader(conn)
	for _, state := range []string{"true", "false"} {
		msg := MessagePayload{ID: "typing-" + state, DiagnosticID: "trace-typing-" + state, Type: "TYPING", From: "typing peer", To: "receiver", Body: state}
		if err = json.NewEncoder(conn).Encode(msg); err != nil {
			t.Fatal(err)
		}
		ack, err := reader.ReadBytes('\n')
		if err != nil || !strings.Contains(string(ack), "OK") {
			t.Fatalf("typing ACK %q: %v", ack, err)
		}
		select {
		case frame := <-client.sendCh:
			if !strings.Contains(string(frame.data), `"isTyping":`+state) || !strings.Contains(string(frame.data), `"diagnosticId":"trace-typing-`+state+`"`) {
				t.Fatalf("wrong typing frame %s", frame.data)
			}
		case <-time.After(3 * time.Second):
			t.Fatal("typing did not reach WebSocket hub")
		}
	}
	if len(receivedMessages(store)) != 0 {
		t.Fatal("typing persisted as chat history")
	}
	t.Log("MEASURED: TCP typing start/stop ACK and STOMP forwarding; no chat history entries")
}
func TestCharacterizationHistoryPersistenceAndPaging(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	stopTestPersistence(store.persistenceWriter)
	for i := 1; i <= 4; i++ {
		store.addMessage("peer", &MessagePayload{ID: fmt.Sprintf("history-%d", i), From: "peer", Body: fmt.Sprintf("body-%d", i), Seq: uint64(i), Timestamp: int64(i * 10000), Status: "DELIVERED"})
	}
	page := store.getMessagesPaged("peer", 4, 0, 2)
	if len(page) != 2 || page[0].Seq != 2 || page[1].Seq != 3 {
		t.Fatalf("paging changed: %+v", page)
	}
	store.persistenceWriter.flushAtomic()
	loaded := &Store{dataFile: store.dataFile, peers: map[string]*Peer{}, messages: map[string][]*MessagePayload{}}
	loaded.loadFromDisk()
	if len(loaded.getMessages("peer")) != 4 {
		t.Fatal("JSON history did not survive reload")
	}
	store.clearMessages("peer")
	if len(store.getMessages("peer")) != 0 {
		t.Fatal("clear history failed")
	}
	t.Log("MEASURED: history paging, explicit atomic disk flush/reload and clear")
}
func TestCharacterizationOutboxOfflineDeferralAndExpiry(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	stopTestPersistence(store.persistenceWriter)
	now := time.Now().UnixMilli()
	pending := &MessagePayload{ID: "pending", To: "offline", TargetPeerID: "offline", From: "me", Body: "pending", Outgoing: true, Status: "SENDING", CreatedAt: now}
	expired := &MessagePayload{ID: "expired", To: "offline", TargetPeerID: "offline", From: "me", Body: "expired", Outgoing: true, Status: "SENDING", CreatedAt: now - 121000}
	store.addMessage("offline", pending)
	store.addMessage("offline", expired)
	obs := &OutboxService{store: store}
	obs.processOutbox()
	if pending.Status != "SENDING" || pending.NextRetryTime < now+3900 {
		t.Fatalf("offline deferral changed: %+v", pending)
	}
	if expired.Status != "FAILED" {
		t.Fatalf("two-minute expiry changed: %s", expired.Status)
	}
	store.persistenceWriter.flushAtomic()
	loaded := &Store{dataFile: store.dataFile}
	loaded.loadFromDisk()
	if len(loaded.messages["offline"]) != 2 || loaded.messages["offline"][0].Status != "SENDING" {
		t.Fatal("outbox not persisted with history")
	}
	t.Log("MEASURED: offline deferral ~4s, expiry after two minutes, pending survives disk reload")
}
func TestCharacterizationOutboxOnlineDelivery(t *testing.T) {
	store, tm, _, _, _ := setupTestInstance(t)
	defer tm.Stop()
	receiver, other, _, _, port := setupTestInstance(t)
	defer other.Stop()
	peer := fmt.Sprintf("127.0.0.1:%d", port)
	store.upsertPeer(&Peer{ID: peer, IPAddress: "127.0.0.1", TCPPort: port, Status: "ONLINE"})
	msg := &MessagePayload{ID: "outbox-online", From: "outbox peer", TargetPeerID: peer, To: peer, Body: "outbox delivery", Type: "text", Outgoing: true, Status: "SENDING", CreatedAt: time.Now().UnixMilli()}
	store.addMessage(peer, msg)
	tm.outbox.processOutbox()
	store.mu.RLock()
	status := msg.Status
	store.mu.RUnlock()
	if status != "DELIVERED" {
		t.Fatalf("outbox status %s", status)
	}
	awaitReceivedMessages(t, receiver, msg.ID)
	t.Log("MEASURED: background outbox delivers to an online loopback peer without renderer")
}
func TestDiagnosticsBoundedMonotonicDurations(t *testing.T) {
	d := &DiagnosticLog{}
	for i := 0; i < 25; i++ {
		trace := d.begin(fmt.Sprint(i), "message", "sender", "TCP", "peer")
		trace.mark("accepted", "")
		trace.mark("queued", "")
	}
	snapshot := d.snapshot()
	if len(snapshot) != 20 {
		t.Fatalf("want 20 traces, got %d", len(snapshot))
	}
	for _, raw := range snapshot {
		var row DiagnosticTrace
		json.Unmarshal(raw, &row)
		if row.start.IsZero() == false {
			t.Fatal("monotonic origin leaked into JSON")
		}
		previous := float64(0)
		for _, p := range row.Phases {
			if p.DurationMs < 0 || p.ElapsedMs < previous {
				t.Fatal("non-monotonic duration")
			}
			previous = p.ElapsedMs
		}
	}
	req := httptest.NewRequest("POST", "/api/diagnostics/events", strings.NewReader(`{"eventId":"test","source":"renderer","stage":"ui_received","durationMs":1.25}`))
	response := httptest.NewRecorder()
	d.observe(response, req)
	if response.Code != 204 || len(d.clientSnapshot()) != 1 {
		t.Fatal("client diagnostic observation failed")
	}
	t.Log("MEASURED: bounded last-20 traces, nonnegative local durations, renderer observation accepted")
}

func TestCharacterizationSuccessfulWriteThenACKTimeoutRetriesFresh(t *testing.T) {
	store, tm, _, _, _ := setupTestInstance(t)
	defer tm.Stop()
	receiver, other, _, _, port := setupTestInstance(t)
	defer other.Stop()
	target := fmt.Sprintf("127.0.0.1:%d", port)
	client, blackhole := net.Pipe()
	defer blackhole.Close()
	// A read consumes the write, so it succeeds, but the peer never provides an ACK.
	go func() { _, _ = bufio.NewReader(blackhole).ReadBytes('\n') }()
	tm.pool.mu.Lock()
	tm.pool.conns[target] = &PooledConn{peerID: target, targetAddr: target, conn: client, reader: bufio.NewReader(client), createdAt: time.Now(), lastUsedAt: time.Now(), isAlive: true}
	tm.pool.mu.Unlock()
	msg, err := tm.SendMessage("blackhole-retry", target, "successful write without ACK", "text")
	if err != nil || msg.Status != "DELIVERED" {
		t.Fatalf("fresh retry did not deliver: %+v %v", msg, err)
	}
	awaitReceivedMessages(t, receiver, msg.ID)
	if tm.pool.retriesPerformed.Load() != 1 {
		t.Fatal("expected one retry after ACK timeout")
	}
	foundTimeout := false
	for _, raw := range store.diagnostics.snapshot() {
		var trace DiagnosticTrace
		json.Unmarshal(raw, &trace)
		for _, phase := range trace.Phases {
			if phase.Stage == "ack_wait_completed" && len(trace.Errors) > 0 {
				foundTimeout = true
			}
		}
	}
	if !foundTimeout {
		t.Fatal("timeout was not observable in diagnostics")
	}
	t.Log("MEASURED: successful write without ACK times out at existing 2.5s deadline, then fresh loopback retry delivers; this is a local simulation, not a two-PC finding")
}

func stopTestPersistence(w *DBPersistenceWriter) {
	close(w.stopCh)
	<-w.doneCh
}
