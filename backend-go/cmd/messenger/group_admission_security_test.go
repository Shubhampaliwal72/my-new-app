package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"reflect"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func rejectGroupWire(t *testing.T, sender, receiver *secureFixture, e domain.GroupEnvelope) {
	t.Helper()
	target := receiver.e.store.GetSelfPeer().ID
	wire := &domain.MessagePayload{ID: "group-negative-" + e.Kind, Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: target, To: target, GroupEnvelope: &e}
	if err := sender.e.security.Bind(wire, target); err != nil {
		t.Fatal(err)
	}
	if err := sender.e.network.AttemptDirectSend(wire); err == nil {
		t.Fatal("unauthorized group frame acknowledged")
	}
}

func TestGroupPinnedOwnerAndRemovalAdmissionThroughPairedTLS(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	g := managedGroup(t, a, b, c)
	before, _ := b.e.store.GetGroupRecord(g.ID)
	forged := domain.CopyGroup(before.Group)
	forged.Revision++
	forged.Name = "tampered signature"
	rejectGroupWire(t, a, b, domain.GroupEnvelope{Kind: "update", GroupID: g.ID, ActorID: g.OwnerID, RecipientID: before.SelfID, Revision: forged.Revision, Definition: &forged})
	// Another genuinely paired member's valid signature cannot replace the
	// original creator, even when it reuses this group's ID and creation time.
	forged = domain.CopyGroup(before.Group)
	forged.OwnerID = c.e.store.GetSelfPeer().ID
	forged.Revision++
	if err := c.e.security.SignGroup(&forged, forged.OwnerID); err != nil {
		t.Fatal(err)
	}
	rejectGroupWire(t, c, b, domain.GroupEnvelope{Kind: "invite", GroupID: g.ID, ActorID: forged.OwnerID, RecipientID: before.SelfID, Revision: forged.Revision, Definition: &forged})
	after, _ := b.e.store.GetGroupRecord(g.ID)
	if !reflect.DeepEqual(before, after) {
		t.Fatal("rejected owner/signature replaced group state")
	}
	bID := b.e.store.GetSelfPeer().ID
	g = changeGroup(t, a, g.ID, domain.ManageGroupRequest{Action: "remove", Revision: g.Revision, MemberID: bID})
	waitRevision(t, b, g.ID, g.Revision)
	current := waitRevision(t, c, g.ID, g.Revision)
	message := domain.GroupMessage{ID: "removed-forgery", GroupID: g.ID, SenderID: bID, SenderName: "Member", Body: "must reject", Timestamp: 1}
	rejectGroupWire(t, b, c, domain.GroupEnvelope{Kind: "message", GroupID: g.ID, ActorID: bID, RecipientID: current.SelfID, Revision: g.Revision, Message: &message})
	content := []byte("removed member file must not arrive")
	sum := sha256.Sum256(content)
	meta := domain.FileAttachment{ID: hex.EncodeToString(sum[:16]), Name: "removed.bin", Type: "application/octet-stream", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}
	saved, err := b.e.store.SaveAttachment(meta, bytes.NewReader(content))
	if err != nil {
		t.Fatal(err)
	}
	message.FileAttachment = &saved
	wire := &domain.MessagePayload{ID: "removed-file", Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: c.e.store.GetSelfPeer().ID, FileAttachment: &saved, GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: g.ID, ActorID: bID, RecipientID: current.SelfID, Revision: g.Revision, Message: &message}}
	if err = b.e.security.Bind(wire, wire.TargetPeerID); err != nil {
		t.Fatal(err)
	}
	if err = b.e.network.AttemptDirectSend(wire); err == nil {
		t.Fatal("removed member file accepted")
	}
	_, file, openErr := c.e.store.OpenAttachment(saved.ID)
	if file != nil {
		file.Close()
	}
	if openErr == nil {
		t.Fatal("removed member file bytes were stored")
	}
	final, _ := c.e.store.GetGroupRecord(g.ID)
	if len(final.Messages) != 0 || final.Group.Revision != g.Revision {
		t.Fatal("removed member changed protected history")
	}
}
