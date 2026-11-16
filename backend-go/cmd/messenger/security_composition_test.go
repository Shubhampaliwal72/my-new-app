package main

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"io"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
)

func TestSecureMessagingFilesTypingReceiptsAndRevocation(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	aID, bID := a.e.store.GetSelfPeer().ID, b.e.store.GetSelfPeer().ID
	a.e.store.UpsertPeer(b.e.store.GetSelfPeer())
	r := httptest.NewRequest("GET", "http://127.0.0.1/api/security", nil)
	w := httptest.NewRecorder()
	a.handler.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatal("security management bypassed local API token")
	}
	if _, err := a.e.messages.SendMessage("unapproved", bID, "must not send", "text"); err == nil {
		t.Fatal("unknown device could send before pairing")
	}
	if len(a.e.store.GetMessages(bID)) != 0 || len(b.e.store.GetMessages(aID)) != 0 {
		t.Fatal("denied send changed history")
	}
	pairFixtures(t, a, b)
	for _, direction := range []struct {
		sender, receiver   *secureFixture
		target, source, id string
	}{{a, b, bID, aID, "secure-a"}, {b, a, aID, bID, "secure-b"}} {
		if _, err := direction.sender.e.messages.SendMessage(direction.id, direction.target, "Private LAN message", "text"); err != nil {
			t.Fatal(err)
		}
		secureWait(t, func() bool {
			for _, m := range direction.sender.e.store.GetMessages(direction.target) {
				if m.ID == direction.id {
					return m.Status == "DELIVERED"
				}
			}
			return false
		})
		secureWait(t, func() bool {
			for _, m := range direction.receiver.e.store.GetMessages(direction.source) {
				if m.ID == direction.id {
					return m.DeviceID == direction.sender.e.security.Identity.ID && !m.Outgoing
				}
			}
			return false
		})
		content := bytes.Repeat([]byte("file\x00private\n"), 6000)
		sum := sha256.Sum256(content)
		meta := domain.FileAttachment{ID: hex.EncodeToString(sum[:16]), Name: "secure.bin", Type: "application/octet-stream", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}
		file, err := direction.sender.e.store.SaveAttachment(meta, bytes.NewReader(content))
		if err != nil {
			t.Fatal(err)
		}
		if _, err = direction.sender.e.messages.SendAttachment(direction.id+"-file", direction.target, file); err != nil {
			t.Fatal(err)
		}
		secureWait(t, func() bool {
			for _, m := range direction.receiver.e.store.GetMessages(direction.source) {
				if m.ID == direction.id+"-file" {
					return m.FileAttachment != nil
				}
			}
			return false
		})
		_, saved, err := direction.receiver.e.store.OpenAttachment(file.ID)
		if err != nil {
			t.Fatal(err)
		}
		got, _ := io.ReadAll(saved)
		saved.Close()
		if !bytes.Equal(got, content) {
			t.Fatal("secure file integrity failed")
		}
	}
	subscription := b.e.bus.Subscribe(context.Background(), 64)
	defer subscription.Close()
	if _, err := a.e.messages.SendTypingObserved(bID, true, 1, "secure-typing"); err != nil {
		t.Fatal(err)
	}
	typingTimeout := time.After(3 * time.Second)
	typingReceived := false
	for !typingReceived {
		select {
		case event := <-subscription.Events():
			typingReceived = event.Destination == "/topic/typing"
		case <-typingTimeout:
			t.Fatal("authenticated typing missing")
		}
	}
	b.e.network.SendReadReceipt(aID, "secure-a")
	secureWait(t, func() bool {
		for _, m := range a.e.store.GetMessages(bID) {
			if m.ID == "secure-a" {
				return m.Status == "READ"
			}
		}
		return false
	})
	service := &app.Service{Store: a.e.store, Sender: a.e.messages, Security: a.e.security}
	job, err := service.SaveSchedule(domain.ScheduledMessage{Target: bID, Body: "Scheduled securely", DueAt: time.Now().Add(time.Minute).UnixMilli(), Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	if job.TargetDeviceID != b.e.security.Identity.ID {
		t.Fatal("schedule omitted stable recipient identity")
	}
	a.action(t, map[string]string{"action": "revoke", "id": b.e.security.Identity.ID})
	service.ScheduleTick(time.Now().Add(2 * time.Minute))
	jobs := a.e.store.ListScheduled()
	if len(jobs) != 1 || jobs[0].Status != "pending" || !strings.Contains(jobs[0].LastError, "Paused") {
		t.Fatal("revoked schedule was not paused")
	}
	if _, err := a.e.messages.SendMessage("revoked", bID, "must not send", "text"); err == nil {
		t.Fatal("revoked send accepted")
	}
	if len(a.e.store.GetMessages(bID)) == 0 {
		t.Fatal("unpairing removed history")
	}
}

func TestSecureGroupsRequireSignedMembershipAndExplicitConsent(t *testing.T) {
	a, b, c := securityFixture(t), securityFixture(t), securityFixture(t)
	pairAllFixtures(t, a, b, c)
	for _, peer := range []*secureFixture{b, c} {
		a.e.store.UpsertPeer(peer.e.store.GetSelfPeer())
	}
	group, err := a.e.messages.CreateGroup(domain.CreateGroupRequest{Name: "Secure team", Members: []string{b.e.store.GetSelfPeer().ID, c.e.store.GetSelfPeer().ID}})
	if err != nil {
		t.Fatal(err)
	}
	for _, peer := range []*secureFixture{b, c} {
		secureWait(t, func() bool { g, ok := peer.e.store.GetGroupRecord(group.ID); return ok && g.PendingApproval })
		if _, err := peer.e.messages.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "unapproved", Body: "must not send"}); err == nil {
			t.Fatal("group consent bypassed")
		}
		if err := peer.e.messages.AcceptSecureGroup(group.ID); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := b.e.messages.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "secure-group", Body: "Authenticated member"}); err != nil {
		t.Fatal(err)
	}
	for _, peer := range []*secureFixture{a, c} {
		secureWait(t, func() bool { g, _ := peer.e.store.GetGroupRecord(group.ID); return len(g.Messages) == 1 })
	}
	content := []byte("Private group file\x00with binary bytes")
	sum := sha256.Sum256(content)
	meta := domain.FileAttachment{ID: hex.EncodeToString(sum[:16]), Name: "group-private.bin", Type: "application/octet-stream", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}
	saved, err := b.e.store.SaveAttachment(meta, bytes.NewReader(content))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = b.e.messages.SendGroupAttachment(group.ID, "secure-group-file", saved); err != nil {
		t.Fatal(err)
	}
	for _, peer := range []*secureFixture{a, c} {
		secureWait(t, func() bool { g, _ := peer.e.store.GetGroupRecord(group.ID); return len(g.Messages) == 2 })
		_, file, openErr := peer.e.store.OpenAttachment(saved.ID)
		if openErr != nil {
			t.Fatal(openErr)
		}
		got, _ := io.ReadAll(file)
		file.Close()
		if !bytes.Equal(got, content) {
			t.Fatal("secure group file integrity failed")
		}
	}
	bad := domain.MessagePayload{ID: "forged", TCPPort: c.e.store.GetSelfPeer().TCPPort, AuthenticatedDeviceID: c.e.security.Identity.ID, GroupEnvelope: &domain.GroupEnvelope{GroupID: group.ID, ActorID: b.e.store.GetSelfPeer().ID, RecipientID: group.SelfID, Kind: "message", Message: &domain.GroupMessage{ID: "forged", GroupID: group.ID, SenderID: b.e.store.GetSelfPeer().ID, Body: "Spoofed", SenderName: "Member", Timestamp: 1}}}
	if a.e.messages.ReceiveGroupEnvelope(bad, "127.0.0.1", "127.0.0.1") == nil {
		t.Fatal("group member impersonation accepted")
	}
}
