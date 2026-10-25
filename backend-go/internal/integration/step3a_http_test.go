package integration

import (
	"bufio"
	"fmt"
	"net"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func Test3AHTTPAcceptanceDoesNotWaitForACK(t *testing.T) {
	store, sender, udp, hub, _ := setupTestInstance(t)
	defer sender.Stop()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closed := make(chan struct{})
	defer close(closed)
	defer listener.Close()
	go func() {
		for {
			c, err := listener.Accept()
			if err != nil {
				return
			}
			go func() { defer c.Close(); bufio.NewReader(c).ReadBytes('\n'); <-closed }()
		}
	}()
	body := fmt.Sprintf("{\"id\":\"http-no-ack\",\"type\":\"text\",\"body\":\"test\",\"targetPeerId\":%q}", listener.Addr().String())
	response := httptest.NewRecorder()
	request := httptest.NewRequest("POST", "/api/messages", strings.NewReader(body))
	done := make(chan struct{})
	started := time.Now()
	go func() { newHTTPHandler(sender.Cfg, store, udp, sender, hub).ServeHTTP(response, request); close(done) }()
	select {
	case <-done:
		t.Logf("MEASURED: HTTP SENDING acceptance returned in %v with peer ACK stalled", time.Since(started))
		if response.Code != 200 || !strings.Contains(response.Body.String(), "SENDING") {
			t.Fatalf("e: expected immediate SENDING, got %d %s", response.Code, response.Body.String())
		}
	case <-time.After(50 * time.Millisecond):
		t.Fatal("e: HTTP handler waited for peer ACK instead of returning within 50 ms")
	}
}
func Test3AInvalidSendDoesNotDereferenceNil(t *testing.T) {
	store, sender, udp, hub, _ := setupTestInstance(t)
	defer sender.Stop()
	defer func() {
		if p := recover(); p != nil {
			t.Errorf("e: invalid target panicked instead of returning validation error: %v", p)
		}
	}()
	response := httptest.NewRecorder()
	req := httptest.NewRequest("POST", "/api/messages", strings.NewReader("{\"id\":\"invalid\",\"targetPeerId\":\"invalid-target\",\"body\":\"x\",\"type\":\"text\"}"))
	newHTTPHandler(sender.Cfg, store, udp, sender, hub).ServeHTTP(response, req)
	if response.Code != 400 {
		t.Fatalf("e: invalid target status=%d, want 400", response.Code)
	}
}
