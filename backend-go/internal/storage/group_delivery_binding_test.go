package storage

import (
	"reflect"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupStaleDeliveryCannotRestoreOldRevisionKeyOrPairing(t *testing.T) {
	s, _ := clearFixture(t, t.TempDir())
	message := domain.GroupMessage{ID: "M", Deliveries: map[string]string{"peer": "SENDING"}, Status: "SENDING"}
	wire := &domain.MessagePayload{ID: "delivery", Status: "SENDING", PairingID: "current", TargetDeviceID: "original-member", GroupEnvelope: &domain.GroupEnvelope{GroupID: "G", Kind: "message", Revision: 2, RecipientID: "peer", Message: &message}}
	s.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: "G", Revision: 2}, Messages: []domain.GroupMessage{message}, Outbox: map[string]*domain.MessagePayload{wire.ID: wire}})
	before, _ := s.GetGroupRecord("G")
	for name, change := range map[string]func(*domain.MessagePayload){
		"stale-revision": func(m *domain.MessagePayload) { m.GroupEnvelope.Revision = 1 },
		"old-pairing":    func(m *domain.MessagePayload) { m.PairingID = "stale" },
		"other-key":      func(m *domain.MessagePayload) { m.TargetDeviceID = "replacement" },
	} {
		t.Run(name, func(t *testing.T) {
			copy := domain.CopyGroupPayload(wire)
			copy.Status = "DELIVERED"
			change(copy)
			s.UpdateGroupDelivery(copy)
			got, _ := s.GetGroupRecord("G")
			if !reflect.DeepEqual(before, got) {
				t.Fatal("stale delivery overwrote current reviewed state")
			}
		})
	}
	valid := domain.CopyGroupPayload(wire)
	valid.Status = "DELIVERED"
	s.UpdateGroupDelivery(valid)
	got, _ := s.GetGroupRecord("G")
	if got.Messages[0].Status != "DELIVERED" {
		t.Fatal("matching current delivery did not update")
	}
}
