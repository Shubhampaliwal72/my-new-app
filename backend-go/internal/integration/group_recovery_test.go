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
		pending = append(pending, &MessagePayload{ID: "envelope-" + target, Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: target, Status: "SENDING", Outgoing: true, CreatedAt: time.Now().Add(-31 * time.Second).UnixMilli(), GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: id, ActorID: "self", RecipientID: target, Message: &message}})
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
