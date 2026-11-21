package main

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func rePairGroupFixtures(t *testing.T, a, b *secureFixture) {
	t.Helper()
	previous, _ := a.e.security.ApprovalToken(b.e.security.Identity.ID)
	a.action(t, map[string]string{"action": "pair", "target": b.e.store.GetSelfPeer().ID})
	var id string
	secureWait(t, func() bool {
		for _, as := range a.state(t).Sessions {
			for _, bs := range b.state(t).Sessions {
				if as.State == "compare" && bs.State == "compare" && as.ID == bs.ID && as.ID != previous {
					id = as.ID
					return true
				}
			}
		}
		return false
	})
	a.action(t, map[string]string{"action": "confirm", "id": id, "link": b.e.store.GetSelfPeer().ID})
	b.action(t, map[string]string{"action": "confirm", "id": id, "link": a.e.store.GetSelfPeer().ID})
	secureWait(t, func() bool {
		left, e1 := a.e.security.ApprovalToken(b.e.security.Identity.ID)
		right, e2 := b.e.security.ApprovalToken(a.e.security.Identity.ID)
		return e1 == nil && e2 == nil && left == id && right == id
	})
}

func TestGroupExplicitRetryRefreshesReviewedPairingWithoutChangingScope(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "retry-original", Body: "same payload"}); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		return len(record.Messages) == 1 && record.Messages[0].Status == "DELIVERED"
	})
	// Fixture models exhausted retry after a lost acknowledgement. The peer
	// already holds this same message; explicit retry must re-ACK, not duplicate.
	a.e.store.Mu.Lock()
	record := a.e.store.Groups[g.ID]
	var stale *domain.MessagePayload
	for id, wire := range record.Outbox {
		if wire.GroupEnvelope.Kind == "message" {
			wire.Status = "FAILED"
			stale = domain.CopyGroupPayload(wire)
			record.Outbox[id] = wire
		}
	}
	record.Messages[0].Status = "FAILED"
	record.Messages[0].Deliveries[b.e.store.GetSelfPeer().ID] = "FAILED"
	a.e.store.Groups[g.ID] = record
	a.e.store.Mu.Unlock()
	if stale == nil {
		t.Fatal("missing failed fixture")
	}
	rePairGroupFixtures(t, a, b)
	if err := a.e.security.CheckBound(stale, stale.TargetPeerID); err == nil {
		t.Fatal("stale background delivery became authorized")
	}
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "retry-original", Body: "same payload"}); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		return record.Messages[0].Status == "DELIVERED"
	})
	now, _ := a.e.security.ApprovalToken(b.e.security.Identity.ID)
	record, _ = a.e.store.GetGroupRecord(g.ID)
	for _, wire := range record.Outbox {
		if wire.GroupEnvelope.Kind == "message" && (wire.PairingID != now || wire.ID != stale.ID || wire.TargetDeviceID != stale.TargetDeviceID || wire.GroupEnvelope.Message.Body != "same payload") {
			t.Fatal("retry lost its reviewed binding/identity/payload")
		}
	}
	peer, _ := b.e.store.GetGroupRecord(g.ID)
	if len(peer.Messages) != 1 {
		t.Fatal("explicit retry duplicated peer history")
	}
}

func TestGroupControlRetryRefreshesOnlyExplicitlyReviewedOriginalKey(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "rename", Revision: g.Revision, Name: "New name"})
	waitRevision(t, b, g.ID, g.Revision)
	var control *domain.MessagePayload
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		for _, wire := range record.Outbox {
			if wire.GroupEnvelope.Kind == "update" && wire.Status == "DELIVERED" {
				control = domain.CopyGroupPayload(wire)
				return true
			}
		}
		return false
	})
	// An equivalent signed definition can decode with nil versus empty optional
	// slices in memory. Replaying it must remain idempotent, while changing
	// signed content without a new owner signature must still be rejected.
	replay := domain.CopyGroupPayload(control)
	replay.AuthenticatedDeviceID = a.e.security.Identity.ID
	replay.GroupEnvelope.Definition.OwnershipTransitions = []domain.GroupOwnershipTransition{}
	if err := b.e.messages.ReceiveGroupEnvelope(*replay, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatalf("canonical duplicate group revision was rejected: %v", err)
	}
	forged := domain.CopyGroupPayload(replay)
	forged.GroupEnvelope.Definition.Name = "unsigned replacement"
	if err := b.e.messages.ReceiveGroupEnvelope(*forged, "127.0.0.1", "127.0.0.1"); err == nil {
		t.Fatal("same-revision content with an invalid signature was accepted")
	}
	markFailed := func() {
		a.e.store.Mu.Lock()
		defer a.e.store.Mu.Unlock()
		record := a.e.store.Groups[g.ID]
		copy := domain.CopyGroupPayload(control)
		copy.Status = "FAILED"
		record.Outbox[copy.ID] = copy
		a.e.store.Groups[g.ID] = record
	}
	markFailed()
	rePairGroupFixtures(t, a, b)
	if err := a.e.security.CheckBound(control, control.TargetPeerID); err == nil {
		t.Fatal("old background control acquired new consent")
	}
	changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "retry", Revision: g.Revision})
	secureWait(t, func() bool {
		wire, ok := a.e.store.GroupDelivery(g.ID, control.ID)
		return ok && wire.Status == "DELIVERED"
	})
	current, _ := a.e.security.ApprovalToken(b.e.security.Identity.ID)
	stored, _ := a.e.store.GroupDelivery(g.ID, control.ID)
	if stored.PairingID != current || stored.TargetDeviceID != control.TargetDeviceID || stored.GroupEnvelope.Revision != control.GroupEnvelope.Revision {
		t.Fatal("control retry changed identity or membership scope")
	}
	control = stored
	markFailed()
	a.action(t, map[string]string{"action": "revoke", "id": b.e.security.Identity.ID})
	if response := a.request(t, "POST", "/api/groups/"+g.ID+"/manage", domain.ManageGroupRequest{Action: "retry", Revision: g.Revision}); response.Code == 200 {
		t.Fatal("explicit retry bypassed blocked member")
	}
	stored, _ = a.e.store.GroupDelivery(g.ID, control.ID)
	if stored.Status != "FAILED" {
		t.Fatal("denied retry changed its saved outcome")
	}
}
