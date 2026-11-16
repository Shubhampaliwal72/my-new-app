package main

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func TestReinstalledDeviceReconnectAndExplicitRetryDeliverBothWays(t *testing.T) {
	a, previous := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, previous)
	target, source := previous.e.store.GetSelfPeer().ID, a.e.store.GetSelfPeer().ID
	a.e.store.UpsertPeer(previous.e.store.GetSelfPeer())
	if _, err := a.e.messages.SendMessage("before-reinstall", target, "Keep original history", "text"); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool { return a.e.store.GetMessages(target)[0].Status == domain.Delivered })
	oldKey := previous.e.security.Identity.ID
	port := previous.e.store.GetSelfPeer().TCPPort
	previous.stopNetwork()
	replacement := securityFixture(t, port)
	a.e.network.Pool.ResetAll()
	request := domain.SendMessageRequest{ID: "after-reinstall", TargetPeerID: target, Body: "Explicit retry after reconnect", Type: "text"}
	if response := a.request(t, "POST", "/api/messages", request); response.Code != 200 {
		t.Fatal(response.Body.String())
	}
	failed := func() bool {
		for _, m := range a.e.store.GetMessages(target) {
			if m.ID == request.ID {
				return m.Status == domain.Failed && m.ErrorCode == "DEVICE_KEY_CHANGED"
			}
		}
		return false
	}
	secureWait(t, failed)
	if len(replacement.e.store.GetMessages(source)) != 0 {
		t.Fatal("a changed key silently received the old message")
	}
	// Retrying alone must not bypass a saved identity mismatch.
	if response := a.request(t, "POST", "/api/messages", request); response.Code != 200 {
		t.Fatal(response.Body.String())
	}
	secureWait(t, failed)
	a.action(t, map[string]string{"action": "forget", "id": oldKey})
	stored := a.e.store.GetMessages(target)[1]
	if err := a.e.security.CheckBound(stored, target); err == nil {
		t.Fatal("background retry changed recipient after reset")
	}
	if len(replacement.e.store.GetMessages(source)) != 0 {
		t.Fatal("reset automatically forwarded an old queued message")
	}
	pairFixtures(t, a, replacement)
	if response := a.request(t, "POST", "/api/messages", request); response.Code != 200 {
		t.Fatalf("explicit retry rejected after confirmed reset: %s", response.Body.String())
	}
	secureWait(t, func() bool {
		for _, m := range a.e.store.GetMessages(target) {
			if m.ID == request.ID {
				return m.Status == domain.Delivered && m.TargetDeviceID == replacement.e.security.Identity.ID && m.ErrorCode == ""
			}
		}
		return false
	})
	secureWait(t, func() bool { return len(replacement.e.store.GetMessages(source)) == 1 })
	if messages := a.e.store.GetMessages(target); len(messages) != 2 || messages[0].Body != "Keep original history" || messages[0].TargetDeviceID != oldKey {
		t.Fatal("reconnect changed historical messages")
	}
	if _, err := replacement.e.messages.SendMessage("reverse-after-reconnect", source, "Reverse delivery", "text"); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		for _, m := range replacement.e.store.GetMessages(source) {
			if m.ID == "reverse-after-reconnect" {
				return m.Status == domain.Delivered
			}
		}
		return false
	})
	secureWait(t, func() bool {
		for _, m := range a.e.store.GetMessages(target) {
			if m.ID == "reverse-after-reconnect" {
				return !m.Outgoing
			}
		}
		return false
	})
}
