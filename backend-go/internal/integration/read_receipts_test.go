package integration

import (
	"fmt"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

func TestReadingConversationReturnsMatchingReadReceiptBothDirections(t *testing.T) {
	a, ta, ua, ha, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, ub, hb, _ := setupTestInstance(t)
	defer tb.Stop()
	a.UpsertPeer(b.GetSelfPeer())
	b.UpsertPeer(a.GetSelfPeer())
	for index, pair := range []struct {
		sender, reader   *Store
		sendTCP, readTCP *TCPMessaging
		udp              *UDPDiscovery
		hub              *WSHub
	}{{a, b, ta, tb, ub, hb}, {b, a, tb, ta, ua, ha}} {
		id := fmt.Sprintf("receipt-%d", index)
		target := pair.reader.GetSelfPeer().ID
		source := pair.sender.GetSelfPeer().ID
		if _, err := pair.sendTCP.SendMessage(id, target, "read me", "text"); err != nil {
			t.Fatal(err)
		}
		pair.sender.MarkRead(target)
		for _, m := range pair.sender.GetMessages(target) {
			if m.ID == id && m.Status != "DELIVERED" {
				t.Fatal("opening own conversation marked outgoing message read")
			}
		}
		waitForFileMessage(t, pair.reader, source, id, "")
		before, _ := pair.sender.PeerRegistry.Lookup(target)
		response := httptest.NewRecorder()
		handler := newHTTPHandler(pair.readTCP.Cfg, pair.reader, pair.udp, pair.readTCP, pair.hub)
		handler.ServeHTTP(response, httptest.NewRequest("POST", "/api/messages/"+url.PathEscape(source)+"/read", strings.NewReader("{}")))
		if response.Code != 200 {
			t.Fatal(response.Code)
		}
		waitForFileMessage(t, pair.sender, target, id, "READ")
		after, _ := pair.sender.PeerRegistry.Lookup(target)
		if before.DisplayName != after.DisplayName {
			t.Fatal("read receipt replaced the device name with its address")
		}
	}
}
