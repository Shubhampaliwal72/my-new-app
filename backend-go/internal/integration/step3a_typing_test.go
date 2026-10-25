package integration

import (
	"fmt"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func Test3AHTTPRemoteTypingCarriesOrderedCounter(t *testing.T) {
	store, sender, udp, hub, _ := setupTestInstance(t)
	defer sender.Stop()
	receiver, other, _, remoteHub, port := setupTestInstance(t)
	defer other.Stop()
	client := subscribeTestHub(t, remoteHub, "/topic/typing")
	target := fmt.Sprintf("127.0.0.1:%d", port)
	handler := newHTTPHandler(sender.Cfg, store, udp, sender, hub)
	post := func(counter int, typing bool) {
		response := httptest.NewRecorder()
		request := httptest.NewRequest("POST", "/api/messages/typing", strings.NewReader(fmt.Sprintf(`{"targetPeerId":%q,"isTyping":%t,"counter":%d}`, target, typing, counter)))
		handler.ServeHTTP(response, request)
		if response.Code != 200 {
			t.Fatal(response.Code)
		}
	}
	post(5, true)
	select {
	case frame := <-client.SendCh:
		if !strings.Contains(string(frame.Data), `"counter":5`) {
			t.Fatalf("counter lost between HTTP, TCP and receiver topic: %s", frame.Data)
		}
	case <-time.After(time.Second):
		t.Fatal("first typing event missing")
	}
	post(4, false)
	select {
	case frame := <-client.SendCh:
		t.Fatalf("stale counter produced event: %s", frame.Data)
	case <-time.After(100 * time.Millisecond):
	}
	post(6, false)
	select {
	case frame := <-client.SendCh:
		if !strings.Contains(string(frame.Data), `"counter":6`) || !strings.Contains(string(frame.Data), `"isTyping":false`) {
			t.Fatal(string(frame.Data))
		}
	case <-time.After(time.Second):
		t.Fatal("stopped typing missing")
	}
	if len(receivedMessages(receiver)) != 0 {
		t.Fatal("typing entered history")
	}
}
