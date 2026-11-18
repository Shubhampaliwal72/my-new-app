package main

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/storage"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSharedEditDedicatedTLSAuthorAndDurableConfirmation(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	pairFixtures(t, c, b)
	a.e.stopEdits()
	b.e.stopEdits()
	c.e.stopEdits()
	peer := b.e.store.GetSelfPeer().ID
	source := a.e.store.GetSelfPeer().ID
	awaitClearMessage(t, a, b, "edit-original", "original plain text")
	response := a.request(t, "PUT", "/api/message-edits", domain.SharedEditSave{PeerID: peer, MessageID: "edit-original", ExpectedRevision: "0", Body: "updated plain text"})
	if response.Code != 200 {
		t.Fatalf("queue %d %s", response.Code, response.Body.String())
	}
	pending := a.e.store.PendingSharedEdits()
	if len(pending) != 1 {
		t.Fatalf("outbox %d", len(pending))
	}
	req := pending[0]
	if view := a.e.store.LocalMessageHistory(peer)[0]; view.SharedEdit.State != "pending" || view.Body != "original plain text" || view.DisplayBody() != "updated plain text" {
		t.Fatalf("local durable view %+v", view)
	}
	reply, err := a.e.security.ExchangeEdit(req)
	if err != nil || reply.Result != "applied" {
		t.Fatalf("TLS edit %+v %v", reply, err)
	}
	if err = a.e.store.MarkSharedEdit(req, reply.Result); err != nil {
		t.Fatal(err)
	}
	replay, err := a.e.security.ExchangeEdit(req)
	if err != nil || replay.Result != "already-applied" {
		t.Fatalf("replay %+v %v", replay, err)
	}
	if view := b.e.store.LocalMessageHistory(source)[0]; view.DisplayBody() != "updated plain text" || view.Body != "original plain text" || view.SharedEdit.Revision != "1" {
		t.Fatalf("receiver %+v", view)
	}
	// A different genuinely paired device is still not the original author.
	context, err := c.e.security.ClearContext(peer)
	if err != nil {
		t.Fatal(err)
	}
	forged := req
	forged.Sender = c.e.security.Identity.ID
	forged.Pairing = context.Pairing
	refused, err := c.e.security.ExchangeEdit(forged)
	if err == nil && refused.Result == "applied" {
		t.Fatal("paired non-author changed original")
	}
	bad := req
	bad.Recipient = c.e.security.Identity.ID
	if _, err = a.e.security.ExchangeEdit(bad); err == nil {
		t.Fatal("wrong target accepted")
	}
	// Original nonce and local provenance remain durable; private fields never
	// entered the ordinary wire payload (covered separately by protocol tests).
	if err = b.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	history := b.request(t, "GET", "/api/messages/"+source, nil)
	if history.Code != 200 || !json.Valid(history.Body.Bytes()) || !strings.Contains(history.Body.String(), "updated plain text") {
		t.Fatalf("HTTP history %d %s", history.Code, history.Body.String())
	}
}

func TestSharedGroupEditOriginalAudienceAndMembershipPause(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b, c)
	a.e.stopEdits()
	b.e.stopEdits()
	c.e.stopEdits()
	if _, e := b.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "member-authored", Body: "member original"}); e != nil {
		t.Fatal(e)
	}
	secureWait(t, func() bool {
		record, _ := b.e.store.GetGroupRecord(g.ID)
		return len(record.Messages) == 1 && record.Messages[0].Status == "DELIVERED"
	})
	target := "group:" + g.ID
	save := domain.SharedEditSave{PeerID: target, MessageID: "member-authored", Body: "shared member update", ExpectedRevision: "0"}
	if e := a.e.messages.SaveSharedEdit(save); e == nil {
		t.Fatal("owner edited member text")
	}
	if e := b.e.messages.SaveSharedEdit(save); e != nil {
		t.Fatal(e)
	}
	pending := b.e.store.PendingSharedEdits()
	if len(pending) != 2 {
		t.Fatal("original audience missing", len(pending))
	}
	for _, request := range pending {
		reply, e := b.e.security.ExchangeEdit(request)
		if e != nil || reply.Result != "applied" {
			t.Fatalf("group apply %v %+v", e, reply)
		}
		if e = b.e.store.MarkSharedEdit(request, reply.Result); e != nil {
			t.Fatal(e)
		}
	}
	views, e := b.e.store.LocalGroupHistory(g.ID)
	if e != nil || views[0].SharedEdit.Confirmed != 2 || views[0].SharedEdit.State != "confirmed" {
		t.Fatalf("group counts %v %+v", e, views)
	}
	for _, req := range pending {
		if req.Recipient == c.e.security.Identity.ID {
			if e := c.e.security.Revoke(a.e.security.Identity.ID); e != nil {
				t.Fatal(e)
			}
			reply, err := b.e.security.ExchangeEdit(req)
			if err == nil && reply.Result != "rejected" {
				t.Fatal("blocked owner still authorized group edits")
			}
			if e := c.e.security.Unblock(a.e.security.Identity.ID); e != nil {
				t.Fatal(e)
			}
		}
	}
	// The second immutable manifest becomes invalid after a membership revision.
	save.ExpectedRevision = "1"
	save.Body = "queued before removal"
	if e = b.e.messages.SaveSharedEdit(save); e != nil {
		t.Fatal(e)
	}
	stale := b.e.store.PendingSharedEdits()
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "remove", Revision: g.Revision, MemberID: c.e.store.GetSelfPeer().ID})
	waitRevision(t, b, g.ID, g.Revision)
	waitRevision(t, c, g.ID, g.Revision)
	for _, req := range stale {
		if b.e.store.CheckSharedEdit(req) == nil {
			t.Fatal("old group manifest not paused")
		}
		if e := b.e.store.MarkSharedEdit(req, "scope-changed"); e != nil {
			t.Fatal(e)
		}
	}
	views, _ = b.e.store.LocalGroupHistory(g.ID)
	if views[0].SharedEdit.State != "paused" {
		t.Fatal("scope change mislabeled")
	}
	save.ExpectedRevision = "2"
	save.Body = "explicit review after removal"
	if e := b.e.messages.SaveSharedEdit(save); e != nil {
		t.Fatal(e)
	}
	reviewed := b.e.store.PendingSharedEdits()
	if len(reviewed) != 1 || reviewed[0].Recipient != a.e.security.Identity.ID {
		t.Fatal("edit disclosed to removed recipient")
	}
	reply, e := b.e.security.ExchangeEdit(reviewed[0])
	if e != nil || reply.Result != "applied" {
		t.Fatalf("reviewed group edit %+v %v", reply, e)
	}
	if e = b.e.store.MarkSharedEdit(reviewed[0], reply.Result); e != nil {
		t.Fatal(e)
	}
	views, _ = b.e.store.LocalGroupHistory(g.ID)
	if views[0].SharedEdit.Excluded != 1 || views[0].SharedEdit.Confirmed != 1 || views[0].SharedEdit.Intended != 1 {
		t.Fatal("excluded member counted as updated")
	}
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "add", Revision: g.Revision, Members: []string{c.e.store.GetSelfPeer().ID}})
	waitRevision(t, b, g.ID, g.Revision)
	waitRevision(t, c, g.ID, g.Revision)
	if err := c.e.messages.AcceptSecureGroup(g.ID); err != nil {
		t.Fatal(err)
	}
	save.ExpectedRevision = "3"
	save.Body = "reviewed after same-key rejoin"
	if err := b.e.messages.SaveSharedEdit(save); err != nil {
		t.Fatal(err)
	}
	jobs := b.e.store.PendingSharedEdits()
	if len(jobs) != 1 || jobs[0].Recipient != a.e.security.Identity.ID {
		t.Fatal("rejoined generation received old edit")
	}
	// Reopen a copied fixture snapshot, never the running profile, to exercise
	// evidence references and pending group intent after a history restart.
	if err := b.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	raw, err := os.ReadFile(b.e.store.DataFile)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	if err = os.WriteFile(filepath.Join(dir, "messengerdb.json"), raw, 0600); err != nil {
		t.Fatal(err)
	}
	reopened, err := storage.New(dir, storage.Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer func() { close(reopened.PersistenceWriter.StopCh); <-reopened.PersistenceWriter.DoneCh }()
	if len(reopened.SharedEdits.Groups) != 1 || len(reopened.PendingSharedEdits()) != 1 {
		t.Fatal("signed snapshot or pending intent lost on restart")
	}
	restored, err := reopened.LocalGroupHistory(g.ID)
	if err != nil || restored[0].SharedEdit.Body != save.Body || restored[0].SharedEdit.Excluded != 1 {
		t.Fatal("group author view did not recover")
	}
}
