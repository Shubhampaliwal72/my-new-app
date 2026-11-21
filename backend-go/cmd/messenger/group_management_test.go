package main

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/security"
	"github.com/yourname/messenger-backend/internal/storage"
	"strings"
	"testing"
	"time"
)

func managedGroup(t *testing.T, a *secureFixture, members ...*secureFixture) domain.GroupView {
	t.Helper()
	pairAllFixtures(t, append([]*secureFixture{a}, members...)...)
	ids := []string{}
	for _, member := range members {
		a.e.store.UpsertPeer(member.e.store.GetSelfPeer())
		ids = append(ids, member.e.store.GetSelfPeer().ID)
	}
	g, err := a.e.messages.CreateGroup(domain.CreateGroupRequest{Name: "Team", Members: ids})
	if err != nil {
		t.Fatal(err)
	}
	for _, member := range members {
		secureWait(t, func() bool { record, ok := member.e.store.GetGroupRecord(g.ID); return ok && record.PendingApproval })
		if err := member.e.messages.AcceptSecureGroup(g.ID); err != nil {
			t.Fatal(err)
		}
	}
	return g
}
func changeGroup(t *testing.T, a *secureFixture, id string, req domain.ManageGroupRequest) domain.GroupView {
	t.Helper()
	response := a.request(t, "POST", "/api/groups/"+id+"/manage", req)
	if response.Code != 200 {
		t.Fatalf("group action %s: %d %s", req.Action, response.Code, response.Body.String())
	}
	var group domain.GroupView
	if err := json.Unmarshal(response.Body.Bytes(), &group); err != nil {
		t.Fatal(err)
	}
	return group
}
func waitRevision(t *testing.T, f *secureFixture, id string, revision uint64) domain.GroupRecord {
	t.Helper()
	secureWait(t, func() bool { g, ok := f.e.store.GetGroupRecord(id); return ok && g.Group.Revision == revision })
	g, _ := f.e.store.GetGroupRecord(id)
	return g
}

func TestAuthenticatedGroupManagementAndLocalDeletion(t *testing.T) {
	a, b, c, d := securityFixture(t), securityFixture(t), securityFixture(t), securityFixture(t)
	pairAllFixtures(t, a, b, c, d)
	g := managedGroup(t, a, b, c)
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "before-change", Body: "Keep our history"}); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool { record, _ := b.e.store.GetGroupRecord(g.ID); return len(record.Messages) == 1 })
	if r := b.request(t, "POST", "/api/groups/"+g.ID+"/manage", domain.ManageGroupRequest{Action: "close", Revision: g.Revision}); r.Code == 200 {
		t.Fatal("non-owner closed the group")
	}
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "rename", Revision: g.Revision, Name: "Project team"})
	if waitRevision(t, c, g.ID, g.Revision).Group.Name != "Project team" {
		t.Fatal("rename did not sync")
	}
	if r := a.request(t, "POST", "/api/groups/"+g.ID+"/manage", domain.ManageGroupRequest{Action: "close", Revision: g.Revision - 1}); r.Code == 200 {
		t.Fatal("stale action overwrote a newer revision")
	}
	bID := b.e.store.GetSelfPeer().ID
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "remove", Revision: g.Revision, MemberID: bID})
	removed := waitRevision(t, b, g.ID, g.Revision)
	if domain.GroupState(removed) != "removed" || len(removed.Messages) != 1 {
		t.Fatal("removal lost history or left messaging active")
	}
	if _, err := b.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "removed-send", Body: "Must not send"}); err == nil {
		t.Fatal("removed member could send")
	}
	waitRevision(t, c, g.ID, g.Revision)
	a.e.store.UpsertPeer(d.e.store.GetSelfPeer())
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "add", Revision: g.Revision, Members: []string{d.e.store.GetSelfPeer().ID}})
	invitation := waitRevision(t, d, g.ID, g.Revision)
	if !invitation.PendingApproval || len(invitation.Messages) != 0 {
		t.Fatal("new member was silently accepted or received old history")
	}
	if err := d.e.messages.AcceptSecureGroup(g.ID); err != nil {
		t.Fatal(err)
	}
	waitRevision(t, c, g.ID, g.Revision)
	// A group member's TLS identity cannot impersonate its creator's signed update.
	before, _ := c.e.store.GetGroupRecord(g.ID)
	forged := domain.CopyGroup(before.Group)
	forged.Revision++
	forged.Name = "Forged"
	attack := domain.MessagePayload{ID: "forged-control", AuthenticatedDeviceID: d.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{Kind: "update", GroupID: g.ID, ActorID: g.OwnerID, RecipientID: before.SelfID, Revision: forged.Revision, Definition: &forged}}
	if c.e.messages.ReceiveGroupEnvelope(attack, "127.0.0.1", "127.0.0.1") == nil {
		t.Fatal("non-owner update accepted")
	}
	// A legitimate departure works through the real encrypted sockets.
	left := changeGroup(t, c, g.ID, domain.ManageGroupRequest{Action: "leave", Revision: g.Revision})
	if left.State != "left" {
		t.Fatal("leaving did not immediately disable local sending")
	}
	secureWait(t, func() bool { record, _ := a.e.store.GetGroupRecord(g.ID); return record.Group.Revision > g.Revision })
	current, _ := a.e.store.GetGroupRecord(g.ID)
	g = domain.GroupSummary(current)
	waitRevision(t, d, g.ID, g.Revision)
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "close", Revision: g.Revision})
	closed := waitRevision(t, d, g.ID, g.Revision)
	if domain.GroupState(closed) != "closed" {
		t.Fatal("group closure did not reach member")
	}
	if _, err := d.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "closed-send", Body: "Must not send"}); err == nil {
		t.Fatal("closed group allowed sending")
	}
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		for _, wire := range record.Outbox {
			if domain.IsPending(wire.Status) {
				return false
			}
		}
		return true
	})
	latestRemoved, _ := b.e.store.GetGroupRecord(g.ID)
	changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "delete", Revision: latestRemoved.Group.Revision})
	deleted, _ := b.e.store.GetGroupRecord(g.ID)
	if !deleted.Hidden || len(deleted.Messages) != 0 {
		t.Fatal("local deletion did not remove history")
	}
	if len(a.e.store.ListGroupRecords()) != 1 {
		t.Fatal("local deletion affected another device")
	}
	changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "delete", Revision: g.Revision})
	ownerCopy, _ := a.e.store.GetGroupRecord(g.ID)
	data, _ := json.Marshal(ownerCopy)
	if strings.Contains(string(data), "Keep our history") {
		t.Fatal("local deletion retained message contents in the delivery outbox")
	}
	if _, err := b.e.store.LocalGroupHistory(g.ID); err == nil {
		t.Fatal("deleted history still accessible")
	}
}

func TestSecureGroupAnnouncementsAreOwnerOnlyBoundedAndRateLimited(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	announcement, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "group-notice-1", Body: "Studio closes at five", Kind: "announcement"})
	if err != nil {
		t.Fatal(err)
	}
	if announcement.Kind != "announcement" || announcement.Status != "SENDING" {
		t.Fatalf("unexpected announcement state: %+v", announcement)
	}
	secureWait(t, func() bool {
		record, ok := b.e.store.GetGroupRecord(g.ID)
		if !ok {
			return false
		}
		for _, message := range record.Messages {
			if message.ID == announcement.ID {
				return message.Kind == "announcement" && message.Body == announcement.Body
			}
		}
		return false
	})
	ownerRecord, _ := a.e.store.GetGroupRecord(g.ID)
	var sentWire *domain.MessagePayload
	for _, wire := range ownerRecord.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Message != nil && wire.GroupEnvelope.Message.ID == announcement.ID {
			sentWire = wire
			break
		}
	}
	if sentWire == nil {
		t.Fatal("durable announcement delivery was not saved")
	}
	sentWire.AuthenticatedDeviceID = a.e.security.Identity.ID
	if err := b.e.messages.ReceiveGroupEnvelope(*sentWire, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatalf("duplicate announcement was not idempotent: %v", err)
	}
	secureWait(t, func() bool {
		record, ok := a.e.store.GetGroupRecord(g.ID)
		if !ok {
			return false
		}
		for _, message := range record.Messages {
			if message.ID == announcement.ID {
				return message.Deliveries[b.e.store.GetSelfPeer().ID] == "DELIVERED"
			}
		}
		return false
	})
	if _, err := b.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "member-notice", Body: "Not owner", Kind: "announcement"}); err == nil {
		t.Fatal("non-owner sent an announcement")
	}
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "group-notice-2", Body: "Too soon", Kind: "announcement"}); err == nil {
		t.Fatal("announcement cooldown was not enforced")
	}
	tooLong := strings.Repeat("x", 2001)
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "group-notice-long", Body: tooLong, Kind: "announcement"}); err == nil {
		t.Fatal("oversized announcement was accepted")
	}
	if _, err := a.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "group-notice-reply", Body: "No reply target", Kind: "announcement", ReplyToMessageID: "group-notice-1"}); err == nil {
		t.Fatal("announcement with a reply target was accepted")
	}
	// A paired member cannot label an ordinary authenticated message as an announcement.
	ownerRecord, _ = a.e.store.GetGroupRecord(g.ID)
	forged := domain.MessagePayload{ID: "forged-announcement", AuthenticatedDeviceID: b.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{Revision: ownerRecord.Group.Revision, GroupID: g.ID, ActorID: b.e.store.GetSelfPeer().ID, RecipientID: ownerRecord.SelfID, Kind: "message", Message: &domain.GroupMessage{ID: "forged-announcement", GroupID: g.ID, SenderID: b.e.store.GetSelfPeer().ID, SenderName: b.e.store.GetSelfPeer().DisplayName, Body: "Forged notice", Timestamp: time.Now().UnixMilli(), Kind: "announcement"}}}
	if a.e.messages.ReceiveGroupEnvelope(forged, "127.0.0.1", "127.0.0.1") == nil {
		t.Fatal("member-authored announcement was accepted")
	}
}

func TestExpiredSecureInvitationNeedsExplicitOwnerResend(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairAllFixtures(t, a, b)
	a.e.store.UpsertPeer(b.e.store.GetSelfPeer())
	g, err := a.e.messages.CreateGroup(domain.CreateGroupRequest{Name: "Expiry test", Members: []string{b.e.store.GetSelfPeer().ID}})
	if err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		record, ok := b.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingApproval
	})
	secureWait(t, func() bool {
		record, ok := a.e.store.GetGroupRecord(g.ID)
		if !ok {
			return false
		}
		for _, wire := range record.Outbox {
			if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "invite" && wire.Status == "DELIVERED" {
				return true
			}
		}
		return false
	})
	record, _ := b.e.store.GetGroupRecord(g.ID)
	ownerRecord, _ := a.e.store.GetGroupRecord(g.ID)
	var original *domain.MessagePayload
	for _, wire := range ownerRecord.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "invite" && wire.GroupEnvelope.RecipientID == record.SelfID {
			original = domain.CopyGroupPayload(wire)
			break
		}
	}
	if original == nil {
		t.Fatal("owner invitation not found")
	}
	original.AuthenticatedDeviceID = a.e.security.Identity.ID
	oldIssued := time.Now().Add(-31 * 24 * time.Hour).UnixMilli()
	record.InvitationIssuedAt = oldIssued
	record.InvitationExpiresAt = oldIssued + (30 * 24 * time.Hour).Milliseconds()
	if err := b.e.store.PutSecureGroup(record); err != nil {
		t.Fatal(err)
	}
	original.CreatedAt = oldIssued // Model a delayed copy of the original invitation.
	if err := b.e.messages.ReceiveGroupEnvelope(*original, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	expired, _ := b.e.store.GetGroupRecord(g.ID)
	if domain.GroupState(expired) != "expired" {
		t.Fatal("expired invitation was not retained as expired")
	}
	if err := b.e.messages.AcceptSecureGroup(g.ID); err == nil {
		t.Fatal("expired invitation was accepted")
	}
	if err := a.e.messages.RetryGroupInvitations(g.ID); err != nil {
		t.Fatal(err)
	}
	renewedDelivered := false
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		updated, ok := b.e.store.GetGroupRecord(g.ID)
		if ok && updated.InvitationIssuedAt > oldIssued && domain.GroupState(updated) == "invited" {
			renewedDelivered = true
			break
		}
		time.Sleep(10 * time.Millisecond)
	}
	if !renewedDelivered {
		outbox, _ := a.e.store.GetGroupRecord(g.ID)
		for _, wire := range outbox.Outbox {
			t.Logf("owner invite attempt id=%s status=%s code=%s error=%s created=%d pairing=%s", wire.ID, wire.Status, wire.ErrorCode, wire.ErrorMessage, wire.CreatedAt, wire.PairingID)
		}
		t.Logf("renewal not received: old-issued=%d member-issued=%d member-expiry=%d", oldIssued, record.InvitationIssuedAt, record.InvitationExpiresAt)
		t.Fatal("owner resend did not renew expired invitation")
	}
	resentOwnerRecord, _ := a.e.store.GetGroupRecord(g.ID)
	resentCount := 0
	for _, wire := range resentOwnerRecord.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "invite" && wire.GroupEnvelope.RecipientID == record.SelfID {
			resentCount++
			if wire.ID == original.ID || wire.CreatedAt <= original.CreatedAt {
				t.Fatal("resend did not create a fresh invitation attempt")
			}
		}
	}
	if resentCount != 1 {
		t.Fatalf("expected one durable current invitation, got %d", resentCount)
	}
	renewed, _ := b.e.store.GetGroupRecord(g.ID)
	newExpiry := renewed.InvitationExpiresAt
	if err := b.e.messages.ReceiveGroupEnvelope(*original, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	afterReplay, _ := b.e.store.GetGroupRecord(g.ID)
	if afterReplay.InvitationExpiresAt != newExpiry {
		t.Fatal("delayed original invitation changed renewed expiry")
	}
	if err := b.e.messages.AcceptSecureGroup(g.ID); err != nil {
		t.Fatalf("resent invitation could not be accepted: %v", err)
	}
	accepted, _ := b.e.store.GetGroupRecord(g.ID)
	if accepted.PendingApproval || domain.GroupState(accepted) != "active" {
		t.Fatal("renewed invitation did not transition to active after consent")
	}
}

func TestGroupOfflineControlsPersistAndRejectReplays(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	initial, _ := a.e.store.GetGroupRecord(g.ID)
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		for _, wire := range record.Outbox {
			if wire.Status != "DELIVERED" {
				return false
			}
		}
		return true
	})
	b.stopNetwork()
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "remove", Revision: g.Revision, MemberID: b.e.store.GetSelfPeer().ID})
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "rename", Revision: g.Revision, Name: "Owner only"})
	stored, _ := a.e.store.GetGroupRecord(g.ID)
	var update *domain.MessagePayload
	for _, wire := range stored.Outbox {
		if wire.GroupEnvelope.Kind == "update" {
			update = wire
		}
	}
	if update == nil || update.GroupEnvelope.Revision != g.Revision {
		t.Fatal("later edits lost an offline removal notice")
	}
	update.CreatedAt = time.Now().Add(-time.Hour).UnixMilli()
	a.e.store.UpdateGroupDelivery(update)
	a.e.messages.Outbox.ProcessOutbox()
	still, _ := a.e.store.GroupDelivery(g.ID, update.ID)
	if still.Status == "FAILED" {
		t.Fatal("offline membership event expired like an ordinary message")
	}
	if err := a.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	loaded := &storage.Store{DataFile: a.e.store.DataFile}
	loaded.LoadFromDisk()
	restored, _ := loaded.GetGroupRecord(g.ID)
	if len(restored.Outbox) == 0 || restored.Group.Revision != g.Revision {
		t.Fatal("membership change/outbox did not survive reload")
	}
	// Recreate the receiver's security manager from the same identity and pins;
	// replay persisted bytes through the production membership validator.
	reopened, err := security.New(b.e.security.Identity, b.e.cfg.DataDir, b.e.store.GetSelfPeer, b.e.store.GetAllPeers)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	b.e.messages.Security = reopened
	update.AuthenticatedDeviceID = a.e.security.Identity.ID
	if err := b.e.messages.ReceiveGroupEnvelope(*update, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	if domain.GroupState(waitRevision(t, b, g.ID, g.Revision)) != "removed" {
		t.Fatal("offline member remained active")
	}
	old := domain.CopyGroup(initial.Group)
	replay := domain.MessagePayload{ID: "old-invitation", AuthenticatedDeviceID: a.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{Kind: "invite", GroupID: g.ID, ActorID: old.OwnerID, RecipientID: b.e.store.GetSelfPeer().ID, Revision: old.Revision, Definition: &old}}
	if err := b.e.messages.ReceiveGroupEnvelope(replay, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatal(err)
	}
	after, _ := b.e.store.GetGroupRecord(g.ID)
	if after.Group.Revision != g.Revision || domain.GroupState(after) != "removed" {
		t.Fatal("old invitation resurrected removed membership")
	}
}

func TestProfileDeviceNameDoesNotReplaceChosenName(t *testing.T) {
	f := securityFixture(t)
	f.e.store.ProfileMu.Lock()
	f.e.store.Profile.DisplayName = "User-Alex"
	f.e.store.Profile.Hostname = "OLD-PC"
	f.e.store.ProfileMu.Unlock()
	f.e.cfg.DeviceName = "NEW-PC"
	f.e.cfg.DisplayName = ""
	f.e.initializeProfile()
	if f.e.store.GetSelfPeer().DisplayName != "User-Alex" || f.e.store.GetSelfPeer().Hostname != "NEW-PC" {
		t.Fatal("device metadata replaced the chosen display name")
	}
	r := &domain.PeerRegistry{}
	r.Put(&domain.Peer{ID: "peer", DisplayName: "User-Alex", Hostname: "NEW-PC"})
	r.Put(&domain.Peer{ID: "peer", DisplayName: "NEW-PC", Hostname: "NEW-PC", NameIsFallback: true})
	peer, _ := r.Lookup("peer")
	if peer.DisplayName != "User-Alex" {
		t.Fatal("fallback discovery replaced a profile name")
	}
	r.Put(&domain.Peer{ID: "peer", DisplayName: "My Station", Hostname: "NEW-PC"})
	peer, _ = r.Lookup("peer")
	if peer.DisplayName != "My Station" {
		t.Fatal("legitimate profile rename was ignored")
	}
}

func TestGroupReinvitationRejectsOldDepartureAndClosedReopen(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	bID := b.e.store.GetSelfPeer().ID
	oldLeave := domain.MessagePayload{ID: "delayed-departure", AuthenticatedDeviceID: b.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{Kind: "leave", GroupID: g.ID, ActorID: bID, RecipientID: g.OwnerID, Revision: g.Revision}}
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "remove", Revision: g.Revision, MemberID: bID})
	waitRevision(t, b, g.ID, g.Revision)
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "add", Revision: g.Revision, Members: []string{bID}})
	invited := waitRevision(t, b, g.ID, g.Revision)
	if !invited.PendingApproval {
		t.Fatal("reinvitation bypassed local consent")
	}
	if err := a.e.messages.ReceiveGroupEnvelope(oldLeave, "127.0.0.1", "127.0.0.1"); err == nil {
		t.Fatal("an old departure removed the reinvited member")
	}
	if err := b.e.messages.AcceptSecureGroup(g.ID); err != nil {
		t.Fatal(err)
	}
	b.e.store.ProfileMu.Lock()
	b.e.store.Profile.DisplayName = "My Station"
	b.e.store.ProfileMu.Unlock()
	if _, err := b.e.messages.SendGroupMessage(g.ID, domain.GroupSendRequest{ID: "friendly-name", Body: "My current profile"}); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool {
		record, _ := a.e.store.GetGroupRecord(g.ID)
		return len(record.Messages) == 1 && record.Messages[0].SenderName == "My Station"
	})
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "close", Revision: g.Revision})
	waitRevision(t, b, g.ID, g.Revision)
	reopen := domain.CopyGroup(g.Group)
	reopen.Revision++
	reopen.ClosedAt = 0
	if err := a.e.security.SignGroup(&reopen, g.OwnerID); err != nil {
		t.Fatal(err)
	}
	wire := domain.MessagePayload{ID: "reopen-closed", AuthenticatedDeviceID: a.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{Kind: "update", GroupID: g.ID, ActorID: g.OwnerID, RecipientID: bID, Revision: reopen.Revision, Definition: &reopen}}
	if err := b.e.messages.ReceiveGroupEnvelope(wire, "127.0.0.1", "127.0.0.1"); err == nil {
		t.Fatal("a closed group was reopened")
	}
	closed, _ := b.e.store.GetGroupRecord(g.ID)
	if domain.GroupState(closed) != "closed" || closed.Group.Revision != g.Revision {
		t.Fatal("rejected update changed the closed group")
	}
}

func TestGroupOwnershipTransferRequiresSuccessorAndSurvivesReplay(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b, c)
	aID, bID := a.e.store.GetSelfPeer().ID, b.e.store.GetSelfPeer().ID
	oldRevision := g.Revision
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: g.Revision, SuccessorID: bID})
	if g.OwnerID != aID || g.PendingTransfer == nil || g.PendingTransfer.SuccessorID != bID {
		t.Fatal("sending an offer changed ownership before successor acceptance")
	}
	secureWait(t, func() bool {
		record, ok := b.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingTransfer != nil
	})
	if err := a.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	ownerRestart := &storage.Store{DataFile: a.e.store.DataFile}
	if err := ownerRestart.LoadFromDisk(); err != nil {
		t.Fatal(err)
	}
	ownerAfterRestart, _ := ownerRestart.GetGroupRecord(g.ID)
	if ownerAfterRestart.PendingTransfer == nil || ownerAfterRestart.PendingTransfer.OwnerID != bID {
		t.Fatal("pending owner offer did not survive restart")
	}
	if err := b.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	successorRestart := &storage.Store{DataFile: b.e.store.DataFile}
	if err := successorRestart.LoadFromDisk(); err != nil {
		t.Fatal(err)
	}
	successorAfterRestart, _ := successorRestart.GetGroupRecord(g.ID)
	if successorAfterRestart.PendingTransfer == nil || successorAfterRestart.PendingTransfer.OwnerID != bID {
		t.Fatal("received offer did not survive restart")
	}
	if record, _ := b.e.store.GetGroupRecord(g.ID); record.Group.OwnerID != aID {
		t.Fatal("successor accepted ownership before an explicit action")
	}
	changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "accept-transfer", Revision: oldRevision})
	secureWait(t, func() bool {
		for _, fixture := range []*secureFixture{a, b, c} {
			record, ok := fixture.e.store.GetGroupRecord(g.ID)
			if !ok || record.Group.Revision != oldRevision+1 || record.Group.OwnerID != bID {
				return false
			}
		}
		return true
	})
	for _, fixture := range []*secureFixture{a, b, c} {
		record, _ := fixture.e.store.GetGroupRecord(g.ID)
		if record.PendingTransfer != nil || record.Group.OwnershipVersion != 1 || len(record.Group.OwnershipTransitions) != 1 {
			t.Fatal("accepted transfer evidence or pending-state cleanup was not persisted")
		}
	}
	ownerRecord, _ := a.e.store.GetGroupRecord(g.ID)
	var transfer *domain.MessagePayload
	for _, wire := range ownerRecord.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "update" && wire.GroupEnvelope.Revision == oldRevision+1 && wire.GroupEnvelope.RecipientID == c.e.store.GetSelfPeer().ID {
			transfer = domain.CopyGroupPayload(wire)
			break
		}
	}
	if transfer == nil {
		t.Fatal("owner did not retain the durable transfer update")
	}
	if _, err := a.e.messages.ManageGroup(g.ID, domain.ManageGroupRequest{Action: "rename", Revision: oldRevision + 1, Name: "Old owner cannot edit"}); err == nil {
		t.Fatal("previous owner retained management authority")
	}
	updated := changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "rename", Revision: oldRevision + 1, Name: "New owner"})
	waitRevision(t, c, g.ID, updated.Revision)
	if record, _ := c.e.store.GetGroupRecord(g.ID); record.Group.Name != "New owner" || record.Group.OwnerID != bID {
		t.Fatal("successor could not administer the transferred group")
	}
	// A delivered transition replay is idempotent and cannot roll the later
	// owner-signed rename back to the transfer snapshot.
	transfer.AuthenticatedDeviceID = a.e.security.Identity.ID
	if err := c.e.messages.ReceiveGroupEnvelope(*transfer, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatalf("accepted transfer replay was not idempotent: %v", err)
	}
	if record, _ := c.e.store.GetGroupRecord(g.ID); record.Group.Name != "New owner" || record.Group.Revision != updated.Revision {
		t.Fatal("transfer replay overwrote newer group state")
	}
	// A second transfer extends, rather than replaces, the accepted authority
	// chain. All existing members validate both handoffs in order.
	cID := c.e.store.GetSelfPeer().ID
	second := changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: updated.Revision, SuccessorID: cID})
	if second.OwnerID != bID || second.PendingTransfer == nil {
		t.Fatal("second transfer changed ownership before consent")
	}
	secureWait(t, func() bool {
		record, ok := c.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingTransfer != nil && record.PendingTransfer.OwnerID == cID
	})
	changeGroup(t, c, g.ID, domain.ManageGroupRequest{Action: "accept-transfer", Revision: updated.Revision})
	secureWait(t, func() bool {
		for _, fixture := range []*secureFixture{a, b, c} {
			record, ok := fixture.e.store.GetGroupRecord(g.ID)
			if !ok || record.Group.Revision != updated.Revision+1 || record.Group.OwnerID != cID || len(record.Group.OwnershipTransitions) != 2 {
				return false
			}
		}
		return true
	})
	for _, fixture := range []*secureFixture{a, b, c} {
		record, _ := fixture.e.store.GetGroupRecord(g.ID)
		legacyDecoded := domain.CopyGroup(record.Group)
		legacyDecoded.OwnershipVersion = 0
		legacyDecoded.OriginalOwnerID, legacyDecoded.OriginalOwnerDeviceID, legacyDecoded.OriginalOwnerPublicKey = "", "", ""
		legacyDecoded.OwnershipTransitions = nil
		if err := domain.VerifyGroupEvidence(legacyDecoded); err == nil {
			t.Fatal("an ownership signature was accepted as legacy evidence")
		}
	}
}

func TestOfflineGroupMemberValidatesFullOwnershipChainOnReconnect(t *testing.T) {
	a, b, c, d := securityFixture(t), securityFixture(t), securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b, c, d)
	dID := d.e.store.GetSelfPeer().ID
	initialD, _ := d.e.store.GetGroupRecord(g.ID)
	first := changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: g.Revision, SuccessorID: b.e.store.GetSelfPeer().ID})
	secureWait(t, func() bool { record, ok := b.e.store.GetGroupRecord(g.ID); return ok && record.PendingTransfer != nil })
	changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "accept-transfer", Revision: first.Revision})
	secureWait(t, func() bool {
		for _, fixture := range []*secureFixture{a, b, c, d} {
			record, ok := fixture.e.store.GetGroupRecord(g.ID)
			if !ok || record.Group.OwnerID != b.e.store.GetSelfPeer().ID || record.Group.Revision != first.Revision+1 {
				return false
			}
		}
		return true
	})
	second := changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: first.Revision + 1, SuccessorID: c.e.store.GetSelfPeer().ID})
	secureWait(t, func() bool { record, ok := c.e.store.GetGroupRecord(g.ID); return ok && record.PendingTransfer != nil })
	changeGroup(t, c, g.ID, domain.ManageGroupRequest{Action: "accept-transfer", Revision: first.Revision + 1})
	secureWait(t, func() bool {
		record, ok := d.e.store.GetGroupRecord(g.ID)
		return ok && record.Group.OwnerID == c.e.store.GetSelfPeer().ID && record.Group.Revision == second.Revision+1
	})
	// Simulate the disposable PC reconnecting from its last saved pre-transfer
	// revision and receiving only the latest signed update.
	if err := d.e.store.PutSecureGroup(initialD); err != nil {
		t.Fatal(err)
	}
	latestOwner, _ := b.e.store.GetGroupRecord(g.ID)
	var catchup *domain.MessagePayload
	for _, wire := range latestOwner.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "update" && wire.GroupEnvelope.Revision == second.Revision+1 && wire.GroupEnvelope.RecipientID == dID {
			catchup = domain.CopyGroupPayload(wire)
			break
		}
	}
	if catchup == nil {
		t.Fatal("successor did not retain the latest update for the offline member")
	}
	catchup.AuthenticatedDeviceID = b.e.security.Identity.ID
	if err := d.e.messages.ReceiveGroupEnvelope(*catchup, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatalf("offline member could not validate the complete owner chain: %v", err)
	}
	restored, _ := d.e.store.GetGroupRecord(g.ID)
	if restored.Group.OwnerID != c.e.store.GetSelfPeer().ID || len(restored.Group.OwnershipTransitions) != 2 || restored.Group.Revision != second.Revision+1 {
		t.Fatal("offline catch-up did not apply the current ownership chain")
	}
}

func TestCanceledOwnershipOfferRejectsDelayedReplay(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	bID := b.e.store.GetSelfPeer().ID
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: g.Revision, SuccessorID: bID})
	ownerRecord, _ := a.e.store.GetGroupRecord(g.ID)
	var offer *domain.MessagePayload
	for _, wire := range ownerRecord.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "transfer-offer" {
			copy := domain.CopyGroupPayload(wire)
			offer = copy
			break
		}
	}
	if offer == nil {
		t.Fatal("transfer offer was not durably queued")
	}
	changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "cancel-transfer", Revision: g.Revision})
	secureWait(t, func() bool {
		record, ok := b.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingTransfer == nil && len(record.CanceledOwnershipOffers) == 1
	})
	offer.AuthenticatedDeviceID = a.e.security.Identity.ID
	if err := b.e.messages.ReceiveGroupEnvelope(*offer, "127.0.0.1", "127.0.0.1"); err != nil {
		t.Fatalf("delayed canceled offer should be safely ignored: %v", err)
	}
	if record, _ := b.e.store.GetGroupRecord(g.ID); record.PendingTransfer != nil || len(record.CanceledOwnershipOffers) != 1 {
		t.Fatal("canceled offer replay restored the pending transfer")
	}
	if _, err := b.e.messages.ManageGroup(g.ID, domain.ManageGroupRequest{Action: "accept-transfer", Revision: g.Revision}); err == nil {
		t.Fatal("successor accepted a canceled offer")
	}
}

func TestDeclinedOwnershipOfferPersistsRejection(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b)
	bID := b.e.store.GetSelfPeer().ID
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "transfer", Revision: g.Revision, SuccessorID: bID})
	secureWait(t, func() bool {
		record, ok := b.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingTransfer != nil
	})
	changeGroup(t, b, g.ID, domain.ManageGroupRequest{Action: "decline-transfer", Revision: g.Revision})
	secureWait(t, func() bool {
		record, ok := a.e.store.GetGroupRecord(g.ID)
		return ok && record.PendingTransfer == nil && len(record.CanceledOwnershipOffers) == 1
	})
	if record, _ := b.e.store.GetGroupRecord(g.ID); record.PendingTransfer != nil || len(record.CanceledOwnershipOffers) != 1 {
		t.Fatal("declined offer was not durably rejected")
	}
	if err := a.e.store.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	restarted := &storage.Store{DataFile: a.e.store.DataFile}
	if err := restarted.LoadFromDisk(); err != nil {
		t.Fatal(err)
	}
	if record, _ := restarted.GetGroupRecord(g.ID); len(record.CanceledOwnershipOffers) != 1 {
		t.Fatal("declined operation replay protection did not survive restart")
	}
}
