package integration

import (
	"bufio"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func writeMaskedTestFrame(t *testing.T, conn net.Conn, payload string) {
	t.Helper()
	if len(payload) > 125 {
		t.Fatal("test control payload too long")
	}
	mask := []byte{1, 2, 3, 4}
	frame := append([]byte{0x81, byte(len(payload)) | 0x80}, mask...)
	for i, b := range []byte(payload) {
		frame = append(frame, b^mask[i%4])
	}
	if _, err := conn.Write(frame); err != nil {
		t.Fatal(err)
	}
}
func TestCharacterizationTCPMessageReachesSTOMPWebSocket(t *testing.T) {
	_, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	receiver, other, _, hub, port := setupTestInstance(t)
	defer other.Stop()
	server := httptest.NewServer(http.HandlerFunc(hub.HandleWebSocket))
	defer server.Close()
	conn, err := net.Dial("tcp", strings.TrimPrefix(server.URL, "http://"))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(5 * time.Second))
	reader := bufio.NewReader(conn)
	fmt.Fprintf(conn, "GET /ws-messenger HTTP/1.1\r\nHost: localhost\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n")
	response, err := http.ReadResponse(reader, nil)
	if err != nil || response.StatusCode != 101 {
		t.Fatalf("WebSocket upgrade: %v %v", response, err)
	}
	writeMaskedTestFrame(t, conn, "CONNECT\naccept-version:1.2\n\n\x00")
	connected, err := readWSFrame(reader)
	if err != nil || !strings.HasPrefix(string(connected), "CONNECTED") {
		t.Fatalf("STOMP connect %q: %v", connected, err)
	}
	writeMaskedTestFrame(t, conn, "SUBSCRIBE\nid:test\ndestination:/topic/messages\n\n\x00")
	// Wait for the actual subscription rather than assume goroutine scheduling order.
	deadline := time.Now().Add(time.Second)
	subscribed := false
	for !subscribed && time.Now().Before(deadline) {
		hub.Mu.RLock()
		for c := range hub.Clients {
			c.SubsMu.RLock()
			subscribed = c.Subs["/topic/messages"]
			c.SubsMu.RUnlock()
		}
		hub.Mu.RUnlock()
		if !subscribed {
			time.Sleep(time.Millisecond)
		}
	}
	if !subscribed {
		t.Fatal("STOMP subscription not installed")
	}
	msg, err := sender.SendMessage("stomp-e2e", fmt.Sprintf("127.0.0.1:%d", port), "transport to real websocket", "text")
	if err != nil || msg.Status != "DELIVERED" {
		t.Fatalf("send failed: %+v %v", msg, err)
	}
	frame, err := readWSFrame(reader)
	if err != nil || !strings.Contains(string(frame), "destination:/topic/messages") || !strings.Contains(string(frame), `"id":"stomp-e2e"`) {
		t.Fatalf("wrong message frame %q: %v", frame, err)
	}
	awaitReceivedMessages(t, receiver, msg.ID)
	t.Log("MEASURED: loopback TCP send/ACK -> receiver memory store -> hub -> actual RFC6455 socket -> STOMP MESSAGE; renderer painting and Windows toast NOT VERIFIED")
}
