package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
)

func clearAction(t *testing.T, f *secureFixture, c app.ClearCommand) domain.ClearView {
	t.Helper()
	w := f.request(t, "POST", "/api/clear", c)
	if w.Code != 200 && w.Code != 202 {
		t.Fatalf("clear HTTP %d: %s", w.Code, w.Body.String())
	}
	var v domain.ClearView
	if err := json.Unmarshal(w.Body.Bytes(), &v); err != nil {
		t.Fatal(err)
	}
	return v
}
func clearStatus(t *testing.T, f *secureFixture, peer string) domain.ClearView {
	t.Helper()
	w := f.request(t, "GET", "/api/clear?scope=everyone&peerId="+peer, nil)
	var v domain.ClearView
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &v) != nil {
		t.Fatal(w.Body.String())
	}
	return v
}
func awaitClearMessage(t *testing.T, sender, receiver *secureFixture, id, body string) {
	t.Helper()
	peer := receiver.e.store.GetSelfPeer().ID
	if _, err := sender.e.messages.SendMessage(id, peer, body, "text"); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		for _, m := range sender.e.store.GetMessages(peer) {
			if m.ID == id && m.Status == "DELIVERED" {
				return true
			}
		}
		return false
	})
}

func TestDurableControlPrepareCommitPreservesNewerMessagesAndAuthenticatesReplay(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	aID, bID := a.e.store.GetSelfPeer().ID, b.e.store.GetSelfPeer().ID
	awaitClearMessage(t, a, b, "A", "before review")
	id := strings.Repeat("d", 32)
	v := clearAction(t, a, app.ClearCommand{Action: "prepare", Peer: bID, Scope: "everyone", ID: id, Expected: "0"})
	if v.State != "prepared" || v.LocalCount != 1 || v.PeerCount != 1 || v.LocalCleared || v.PeerConfirmed {
		t.Fatalf("invalid prepared state %+v", v)
	}
	ctx, err := a.e.security.ClearContext(bID)
	if err != nil {
		t.Fatal(err)
	}
	op, err := a.e.store.ClearOperation(ctx, "everyone", id)
	if err != nil {
		t.Fatal(err)
	}
	awaitClearMessage(t, a, b, "C", "arrived after scope preparation")
	// Duplicate preparation must not recapture C.
	dup := clearAction(t, a, app.ClearCommand{Action: "prepare", Peer: bID, Scope: "everyone", ID: id, Expected: "0"})
	if dup.LocalCount != 1 || dup.PeerCount != 1 {
		t.Fatal("HTTP retry expanded the clear scope")
	}
	pending := clearAction(t, a, app.ClearCommand{Action: "commit", Peer: bID, Scope: "everyone", ID: id})
	if pending.PeerConfirmed || pending.State != "pending" || !pending.LocalCleared {
		t.Fatal("local acceptance claimed peer completion")
	}
	secureWait(t, func() bool { return clearStatus(t, a, bID).PeerConfirmed })
	for _, direction := range []struct {
		f    *secureFixture
		peer string
	}{{a, bID}, {b, aID}} {
		history := direction.f.e.store.GetMessages(direction.peer)
		if len(history) != 1 || history[0].ID != "C" {
			t.Fatal("prepared clear deleted a newer message")
		}
	}
	awaitClearMessage(t, b, a, "D", "after confirmed clear")
	for i := 0; i < 1500; i++ {
		b.e.messages.Dedup.MarkSeen(fmt.Sprint("unrelated-control-", i))
	}
	r := op.Request
	r.Action, r.Token, r.Digest = "commit", op.RemoteToken, op.RemoteDigest
	reply, err := a.e.security.ExchangeClear(ctx, r)
	if err != nil || reply.Result != "already-applied" {
		t.Fatal("durable outcome depended on the legacy ring", err)
	}
	if len(b.e.store.GetMessages(aID)) != 2 {
		t.Fatal("replay erased newer content")
	}
	for _, alter := range []func(*domain.ClearRequest){func(r *domain.ClearRequest) { r.Sender = b.e.security.Identity.ID }, func(r *domain.ClearRequest) { r.Recipient = a.e.security.Identity.ID }, func(r *domain.ClearRequest) { r.Pairing = strings.Repeat("f", 64) }, func(r *domain.ClearRequest) { r.Digest = strings.Repeat("f", 64) }} {
		bad := r
		alter(&bad)
		if _, err = a.e.security.ExchangeClear(ctx, bad); err == nil {
			t.Fatal("forged control was accepted")
		}
	}
	if len(b.e.store.GetMessages(aID)) != 2 {
		t.Fatal("denied control changed history")
	}
	a.action(t, map[string]string{"action": "revoke", "id": b.e.security.Identity.ID})
	if _, err = a.e.security.ExchangeClear(ctx, r); err == nil {
		t.Fatal("blocked control admitted")
	}
}

func TestLocalOnlyClearAndControlAPIRequireExplicitScopeAndLocalAuthorization(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	aID, bID := a.e.store.GetSelfPeer().ID, b.e.store.GetSelfPeer().ID
	awaitClearMessage(t, a, b, "A", "local clear only")
	id := strings.Repeat("e", 32)
	clearAction(t, a, app.ClearCommand{Action: "prepare", Peer: bID, Scope: "me", ID: id, Expected: "0"})
	awaitClearMessage(t, b, a, "C", "newer reverse direction")
	v := clearAction(t, a, app.ClearCommand{Action: "commit", Peer: bID, Scope: "me", ID: id})
	if v.State != "confirmed" || v.PeerConfirmed || !v.LocalCleared {
		t.Fatal("local-only operation claimed remote confirmation")
	}
	if got := a.e.store.GetMessages(bID); len(got) != 1 || got[0].ID != "C" {
		t.Fatal("local clear widened its scope")
	}
	if len(b.e.store.GetMessages(aID)) != 2 {
		t.Fatal("local-only action changed the peer")
	}
	r := httptest.NewRequest(http.MethodPost, "http://127.0.0.1/api/clear", strings.NewReader(`{"action":"commit"}`))
	w := httptest.NewRecorder()
	a.handler.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatal("clear API bypassed local token protection")
	}
	response := a.request(t, "DELETE", "/api/messages/"+bID+"?scope=everyone", nil)
	if response.Code < 400 {
		t.Fatal("old local endpoint bypassed fixed-scope review")
	}
}
