package main

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"testing"
)

func TestSecureMigrationRetainsHistoryAndScopesMessageIDs(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	pairFixtures(t, a, c)
	bID, cID := b.e.store.GetSelfPeer().ID, c.e.store.GetSelfPeer().ID
	for _, peer := range []string{bID, cID} {
		if !a.e.store.InsertMemory(peer, &domain.MessagePayload{ID: "same-id", Type: "text", Body: "Historical copy", From: "old", To: peer, TargetPeerID: peer, Outgoing: true, Status: "DELIVERED"}) {
			t.Fatal("message IDs collided across authenticated conversations")
		}
	}
	a.e.messages.ApplyReadReceipt(bID, "same-id")
	if a.e.store.GetMessages(bID)[0].Status != "READ" || a.e.store.GetMessages(cID)[0].Status != "DELIVERED" {
		t.Fatal("receipt affected another device's history")
	}
	a.e.store.ClearMessages(bID)
	if len(a.e.store.GetMessages(cID)) != 1 {
		t.Fatal("clear crossed authenticated conversation boundary")
	}
	if !a.e.store.DeleteMessage(cID, "same-id") || !a.e.store.InsertMemory(bID, &domain.MessagePayload{ID: "same-id", Body: "Different peer", Type: "text"}) {
		t.Fatal("local tombstone crossed device namespaces")
	}
	legacy := domain.GroupRecord{Group: domain.Group{ID: strings.Repeat("c", 32), Name: "Old group", OwnerID: a.e.store.GetSelfPeer().ID, CreatedAt: 1, Members: []domain.GroupMember{{ID: a.e.store.GetSelfPeer().ID, DisplayName: "Owner"}, {ID: bID, DisplayName: "Member"}}}, SelfID: a.e.store.GetSelfPeer().ID, Messages: []domain.GroupMessage{{ID: "historical", Body: "Keep this unverified history", Timestamp: 1}}}
	if !a.e.store.PutGroupRecord(legacy) {
		t.Fatal("could not preserve existing group")
	}
	if _, err := a.e.messages.SendGroupMessage(legacy.Group.ID, domain.GroupSendRequest{ID: "before-migration", Body: "must not send"}); err == nil {
		t.Fatal("old group automatically trusted")
	}
	if err := a.e.messages.SecureGroup(legacy.Group.ID); err != nil {
		t.Fatal(err)
	}
	group, _ := a.e.store.GetGroupRecord(legacy.Group.ID)
	if len(group.Messages) != 1 || group.Messages[0].Body != legacy.Messages[0].Body || group.Group.SecurityVersion != 1 {
		t.Fatal("group migration rewrote old history")
	}
	secureWait(t, func() bool {
		invitation, ok := b.e.store.GetGroupRecord(legacy.Group.ID)
		return ok && invitation.PendingApproval
	})
	if err := b.e.messages.AcceptSecureGroup(legacy.Group.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := a.e.messages.SendGroupMessage(legacy.Group.ID, domain.GroupSendRequest{ID: "after-migration", Body: "Secure group message", ReplyToMessageID: "historical"}); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool { g, _ := b.e.store.GetGroupRecord(legacy.Group.ID); return len(g.Messages) == 1 })
}
