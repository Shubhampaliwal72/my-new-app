package integration

import (
	"bufio"
	"encoding/json"
	"fmt"
	"net"
	"net/http/httptest"
	"net/url"
	"os"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/protocol"
)

func TestClearBothDoesNotCreatePendingChatOrBreakNextSend(t *testing.T) {
	sender, a, udp, hub, _ := setupTestInstance(t)
	defer a.Stop()
	receiver, b, _, _, _ := setupTestInstance(t)
	defer b.Stop()
	target, source := receiver.GetSelfPeer().ID, sender.GetSelfPeer().ID
	sender.UpsertPeer(receiver.GetSelfPeer())
	receiver.UpsertPeer(sender.GetSelfPeer())
	sender.AddMessage(target, &MessagePayload{ID: "old-local", Body: "before", Type: "text", Status: "DELIVERED"})
	receiver.AddMessage(source, &MessagePayload{ID: "old-remote", Body: "before", Type: "text", Status: "DELIVERED"})
	handler := newHTTPHandler(a.Cfg, sender, udp, a, hub)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("DELETE", "/api/messages/"+url.PathEscape(target)+"?scope=everyone", nil))
	if response.Code != 200 {
		t.Fatalf("clear HTTP: %d %s", response.Code, response.Body.String())
	}
	until := time.Now().Add(2 * time.Second)
	for len(receiver.GetMessages(source)) != 0 && time.Now().Before(until) {
		time.Sleep(time.Millisecond)
	}
	if len(receiver.GetMessages(source)) != 0 {
		t.Fatal("peer did not clear")
	}
	if len(sender.GetMessages(target)) != 0 {
		t.Fatal("clear command appeared as a local chat")
	}
	sender.Mu.RLock()
	for _, list := range sender.Messages {
		for _, m := range list {
			if m.Type == "CLEAR_CHAT" {
				sender.Mu.RUnlock()
				t.Fatal("clear control was stored for outbox/persistence")
			}
		}
	}
	sender.Mu.RUnlock()
	// This waits behind the clear on the same sender lane: it also proves the
	// valid OK ACK completed the control job instead of retrying for two minutes.
	if _, err := a.SendMessage("after-clear", target, "After clear", "text"); err != nil {
		t.Fatal(err)
	}
	if messages := receiver.GetMessages(source); len(messages) != 1 || messages[0].Body != "After clear" {
		t.Fatalf("next message was lost: %+v", messages)
	}
}

func TestRetriedClearIsIdempotent(t *testing.T) {
	store, receiver, _, _, port := setupTestInstance(t)
	defer receiver.Stop()
	source := "127.0.0.1:12345"
	conn, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(2 * time.Second))
	reader := bufio.NewReader(conn)
	clear := &MessagePayload{ID: "same-clear", Type: "CLEAR_CHAT", From: "Peer", SenderPeerID: source, TCPPort: 12345, Body: "clear"}
	for attempt := 0; attempt < 2; attempt++ {
		if attempt == 1 {
			store.AddMessage(source, &MessagePayload{ID: "new-after-clear", Body: "keep", Type: "text", Status: "DELIVERED"})
		}
		frame, _ := protocol.EncodeFrame(clear)
		if _, err = conn.Write(frame); err != nil {
			t.Fatal(err)
		}
		line, err := reader.ReadBytes('\n')
		if err != nil {
			t.Fatal(err)
		}
		if err = protocol.ValidateACK(line, clear.ID, "OK"); err != nil {
			t.Fatal(err)
		}
	}
	if len(store.GetMessages(source)) != 1 {
		t.Fatal("a repeated clear deleted newer messages")
	}
}

func TestLegacyClearRowsAreExcludedFromHistoryAndReload(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	stopTestPersistence(store.PersistenceWriter)
	payload := map[string]interface{}{"messages": map[string]interface{}{"peer": []*MessagePayload{
		{ID: "legacy", Type: "CLEAR_CHAT", Body: "clear", Status: "SENDING"},
		{ID: "keep", Type: "text", Body: "clear", Status: "DELIVERED"},
	}}}
	data, _ := json.Marshal(payload)
	if err := os.WriteFile(store.DataFile, data, 0600); err != nil {
		t.Fatal(err)
	}
	store.LoadFromDisk()
	list := store.GetMessages("peer")
	if len(list) != 1 || list[0].ID != "keep" {
		t.Fatalf("legacy cleanup removed text or retained controls: %+v", list)
	}
	if store.InsertMemory("peer", &MessagePayload{ID: "new-control", Type: "CLEAR_CHAT"}) {
		t.Fatal("control inserted into chat storage")
	}
}
