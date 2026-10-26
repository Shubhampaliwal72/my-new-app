package integration

import (
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/messaging"
)

func TestInteractiveRetryWindowAndLongerFileRecovery(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	now := time.Now().UnixMilli()
	for _, row := range []struct {
		id     string
		age    time.Duration
		file   bool
		status string
	}{
		{"text-recovering", 25 * time.Second, false, "SENDING"},
		{"text-expired", 31 * time.Second, false, "FAILED"},
		{"file-recovering", 45 * time.Second, true, "SENDING"},
		{"file-expired", 121 * time.Second, true, "FAILED"},
	} {
		t.Run(row.id, func(t *testing.T) {
			m := &MessagePayload{ID: row.id, From: "me", To: "offline", TargetPeerID: "offline", Body: row.id, Type: "text", Outgoing: true, Status: "SENDING", CreatedAt: now - row.age.Milliseconds()}
			if row.file {
				m.Type = "FILE"
				m.FileAttachment = &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "report.txt"}
			}
			store.AddMessage("offline", m)
			outbox := &OutboxService{Store: store, Publisher: store.WSHub}
			outbox.ProcessOutbox()
			var saved *MessagePayload
			for _, candidate := range store.GetMessages("offline") {
				if candidate.ID == m.ID {
					saved = candidate
				}
			}
			if saved == nil || saved.Status != row.status {
				t.Fatalf("unexpected saved state: %+v", saved)
			}
			if row.status == "FAILED" && !strings.Contains(saved.ErrorMessage, "choose Retry") {
				t.Fatal("expiry did not explain recovery")
			}
		})
	}
}

func TestPeerWorkerExpiresTextBeforeAnotherNetworkAttempt(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	m := &MessagePayload{ID: "expired-worker", From: "me", To: "offline", TargetPeerID: "offline", Body: "expired", Type: "text", Outgoing: true, Status: "SENDING", CreatedAt: time.Now().Add(-31 * time.Second).UnixMilli()}
	store.AddMessage("offline", m)
	network := &networkDouble{}
	service := &messaging.Service{Store: store, Publisher: store.WSHub, Network: network}
	done, delay := service.DeliverMessage(m, nil)
	if !done || delay != 0 || network.attempts != 0 || m.Status != "FAILED" || !strings.Contains(m.ErrorMessage, "30 seconds") {
		t.Fatalf("expired worker kept retrying: done=%v delay=%v attempts=%d message=%+v", done, delay, network.attempts, m)
	}
}
