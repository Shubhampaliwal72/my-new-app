package integration

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"testing"
	"time"
)

func TestGroupPartialDeliveryAndExpiredOutboxPersist(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	id := strings.Repeat("a", 32)
	group := domain.GroupRecord{Group: domain.Group{ID: id, Name: "Team", OwnerID: "self", Members: []domain.GroupMember{{ID: "self"}, {ID: "one"}, {ID: "two"}}}, SelfID: "self"}
	store.PutGroupRecord(group)
	message := domain.GroupMessage{ID: "message", GroupID: id, Body: "partial", Outgoing: true, Status: "SENDING", Deliveries: map[string]string{"one": "SENDING", "two": "SENDING"}}
	var pending []*MessagePayload
	for _, target := range []string{"one", "two"} {
		pending = append(pending, &MessagePayload{ID: "envelope-" + target, Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: target, Status: "SENDING", Outgoing: true, CreatedAt: time.Now().Add(-25 * time.Hour).UnixMilli(), GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: id, ActorID: "self", RecipientID: target, Message: &message}})
	}
	store.InsertGroupMessage(id, message, pending)
	pending[1].ErrorCode = "PROTOCOL_UNCONFIRMED"
	store.UpdateGroupDelivery(pending[1])
	pending[0].Status = "DELIVERED"
	store.UpdateGroupDelivery(pending[0])
	obs := &OutboxService{Store: store, Publisher: store.WSHub}
	obs.ProcessOutbox()
	stored, _ := store.GetGroupRecord(id)
	if stored.Messages[0].Status != "FAILED" || stored.Messages[0].Deliveries["one"] != "DELIVERED" || stored.Messages[0].Deliveries["two"] != "FAILED" {
		t.Fatalf("partial delivery incorrectly reported: %+v", stored.Messages[0])
	}
	if stored.Outbox["envelope-two"].ErrorMessage != domain.ConnectionGuidance("PROTOCOL_UNCONFIRMED") {
		t.Fatal("group scanner lost the member's last protocol refusal", stored.Outbox["envelope-two"])
	}
	// Returned values are independent of live repository maps.
	stored.Messages[0].Deliveries["one"] = "FAILED"
	again, _ := store.GetGroupRecord(id)
	if again.Messages[0].Deliveries["one"] != "DELIVERED" {
		t.Fatal("caller mutated group repository")
	}
	store.PersistenceWriter.FlushAtomic()
	loaded := &Store{DataFile: store.DataFile}
	loaded.LoadFromDisk()
	restored, ok := loaded.GetGroupRecord(id)
	if !ok || restored.Messages[0].Deliveries["one"] != "DELIVERED" || restored.Outbox["envelope-two"].Status != "FAILED" || restored.Outbox["envelope-two"].ErrorCode != "PROTOCOL_UNCONFIRMED" || restored.Outbox["envelope-two"].ErrorMessage != domain.ConnectionGuidance("PROTOCOL_UNCONFIRMED") {
		t.Fatal("group recovery state not persisted")
	}
}

func TestGroupResumeTransferDoesNotExpireInOutboxScanner(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	id := strings.Repeat("a", 32)
	group := domain.GroupRecord{Group: domain.Group{ID: id, Name: "Team", OwnerID: "self", Members: []domain.GroupMember{{ID: "self"}, {ID: "one"}}}, SelfID: "self"}
	store.PutGroupRecord(group)
	attachment := &domain.FileAttachment{ID: strings.Repeat("b", 32), Name: "large.bin", Size: 8}
	message := domain.GroupMessage{ID: "resumable-message", GroupID: id, FileAttachment: attachment, Outgoing: true, Status: "SENDING", Deliveries: map[string]string{"one": "SENDING"}}
	envelope := &MessagePayload{ID: "transfer-envelope", Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: "one", Status: "SENDING", Outgoing: true, TransferID: "transfer-identity", CreatedAt: time.Now().Add(-8 * 24 * time.Hour).UnixMilli(), NextRetryTime: time.Now().Add(time.Hour).UnixMilli(), GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: id, ActorID: "self", RecipientID: "one", Message: &message}}
	store.InsertGroupMessage(id, message, []*MessagePayload{envelope})
	(&OutboxService{Store: store, Publisher: store.WSHub}).ProcessOutbox()
	stored, ok := store.GroupDelivery(id, envelope.ID)
	if !ok || stored.Status != "SENDING" {
		t.Fatalf("resumable group transfer was expired by ordinary message policy: %+v exists=%v", stored, ok)
	}
}

func TestOrdinaryGroupFileUsesSevenDayRetryWindow(t *testing.T) {
	for _, row := range []struct {
		name string
		age  time.Duration
		want string
	}{{"before-expiry", 6 * 24 * time.Hour, "SENDING"}, {"after-expiry", 8 * 24 * time.Hour, "FAILED"}} {
		t.Run(row.name, func(t *testing.T) {
			store := newStore(t.TempDir(), newWSHub())
			defer stopTestPersistence(store.PersistenceWriter)
			id := strings.Repeat("a", 32)
			store.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: id, Name: "Team", OwnerID: "self", Members: []domain.GroupMember{{ID: "self"}, {ID: "one"}}}, SelfID: "self"})
			attachment := &domain.FileAttachment{ID: strings.Repeat("b", 32), Name: "legacy.bin", Size: 8}
			message := domain.GroupMessage{ID: "file-message", GroupID: id, FileAttachment: attachment, Outgoing: true, Status: "SENDING", Deliveries: map[string]string{"one": "SENDING"}}
			envelope := &MessagePayload{ID: "file-envelope", Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: "one", Status: "SENDING", Outgoing: true, CreatedAt: time.Now().Add(-row.age).UnixMilli(), NextRetryTime: time.Now().Add(time.Hour).UnixMilli(), GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: id, ActorID: "self", RecipientID: "one", Message: &message}}
			store.InsertGroupMessage(id, message, []*MessagePayload{envelope})
			(&OutboxService{Store: store, Publisher: store.WSHub}).ProcessOutbox()
			stored, ok := store.GroupDelivery(id, envelope.ID)
			if !ok || stored.Status != row.want {
				t.Fatalf("group file retry state=%+v exists=%v, want %s", stored, ok, row.want)
			}
		})
	}
}
