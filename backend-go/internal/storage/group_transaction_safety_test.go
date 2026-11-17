package storage

import (
	"bytes"
	"fmt"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupSecurityCommitDoesNotExposeTentativeStateOrLoseConcurrentArrival(t *testing.T) {
	for _, consent := range []bool{true, false} {
		for _, fail := range []bool{true, false} {
			t.Run(fmt.Sprintf("consent=%v/fail=%v", consent, fail), func(t *testing.T) {
				s, _ := clearFixture(t, t.TempDir())
				message := domain.GroupMessage{ID: "A", Body: "original", Status: "SENDING", Deliveries: map[string]string{"peer": "SENDING"}}
				wire := &domain.MessagePayload{ID: "delivery", Status: "SENDING", GroupEnvelope: &domain.GroupEnvelope{Kind: "message", GroupID: "group", Revision: 1, RecipientID: "peer", Message: &message}}
				original := domain.GroupRecord{Group: domain.Group{ID: "group", Revision: 1}, SelfID: "self", PendingApproval: true, Messages: []domain.GroupMessage{message}, Outbox: map[string]*domain.MessagePayload{wire.ID: wire}}
				s.PutGroupRecord(original)
				if err := s.PersistenceWriter.FlushAtomic(); err != nil {
					t.Fatal(err)
				}
				before := readClearBytes(t, s.DataFile)
				candidate := domain.CopyGroupRecord(original)
				if consent {
					candidate.PendingApproval = false
				} else {
					candidate.Group.Revision = 2
				}
				entered, release := make(chan struct{}), make(chan struct{})
				var once sync.Once
				defer once.Do(func() { close(release) })
				s.Options.HistoryIOFault = func(stage string) error {
					if stage == "write" {
						close(entered)
						<-release
						if fail {
							return fmt.Errorf("injected group write failure")
						}
					}
					return nil
				}
				finished := make(chan error, 1)
				go func() {
					if consent {
						finished <- s.PutSecureGroup(candidate)
					} else {
						finished <- s.CommitGroupState(candidate, nil)
					}
				}()
				<-entered
				read := make(chan domain.GroupRecord, 1)
				go func() { g, _ := s.GetGroupRecord("group"); read <- g }()
				arrival := make(chan bool, 1)
				go func() {
					arrival <- s.InsertGroupMessage("group", domain.GroupMessage{ID: "C", Body: "concurrent arrival"}, nil)
				}()
				delivery := make(chan struct{})
				go func() {
					copy := domain.CopyGroupPayload(wire)
					copy.Status = "DELIVERED"
					s.UpdateGroupDelivery(copy)
					close(delivery)
				}()
				exposed := false
				select {
				case <-read:
					exposed = true
				case <-time.After(25 * time.Millisecond):
				}
				once.Do(func() { close(release) })
				err := <-finished
				if !exposed {
					<-read
				}
				inserted := <-arrival
				<-delivery
				s.Options.HistoryIOFault = nil
				if exposed {
					t.Fatal("uncommitted consent/revision exposed to a reader")
				}
				if (err != nil) != fail {
					t.Fatal("wrong group commit outcome", err)
				}
				if !inserted {
					t.Fatal("concurrent insertion failed")
				}
				got, _ := s.GetGroupRecord("group")
				if len(got.Messages) != 2 || got.Messages[1].ID != "C" {
					t.Fatal("rollback/commit lost a concurrent arrival")
				}
				if got.Messages[0].Deliveries["peer"] != "DELIVERED" {
					t.Fatal("rollback/commit lost a concurrent delivery acknowledgement")
				}
				if fail && (!got.PendingApproval || got.Group.Revision != 1 || !bytes.Equal(before, readClearBytes(t, s.DataFile))) {
					t.Fatal("failed group change altered durable/original state")
				}
			})
		}
	}
}
