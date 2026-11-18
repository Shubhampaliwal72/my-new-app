package integration

import (
	"errors"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/messaging"
)

func TestDeliveryKeepsLastFailureCategoryWithoutChangingRetries(t *testing.T) {
	for _, code := range []string{"CONNECTION_UNAVAILABLE", "SECURE_CONNECTION_FAILED", "PAIRING_UNCONFIRMED", "PROTOCOL_UNCONFIRMED"} {
		t.Run(code, func(t *testing.T) {
			repo := &memoryRepository{State: domain.State{Messages: make(map[string][]*domain.MessagePayload)}}
			m := &domain.MessagePayload{ID: "keep-id", TargetPeerID: "peer", Body: "keep body", Outgoing: true, Status: domain.Sending, CreatedAt: time.Now().UnixMilli(), AttemptCount: 1}
			repo.AddMessage("peer", m)
			network := &networkDouble{failure: domain.ConnectionFailure{Code: code, Reason: "fixture refusal"}}
			service := messaging.New(config.New("test"), repo, network, newDiagnosticLog(), network, network)
			trace := service.Diagnostics.Begin(m.ID, "message", "sender", "TCP", "peer")
			if done, delay := service.DeliverMessage(m, trace); done || delay != 37*time.Millisecond || m.Status != domain.Sending || m.ErrorCode != code || m.ErrorMessage != "" {
				t.Fatalf("changed retry policy or lost failure category: %+v", m)
			}
			// A later unknown failure must not retain an earlier compatibility diagnosis.
			network.failure = errors.New("unclassified fixture failure")
			service.DeliverMessage(m, trace)
			if m.ErrorCode != "" {
				t.Fatal("stale protocol category survived a different last failure")
			}
			network.failure = domain.ConnectionFailure{Code: code}
			service.DeliverMessage(m, trace)
			m.CreatedAt = time.Now().Add(-31 * time.Second).UnixMilli()
			attempts := network.attempts
			if done, _ := service.DeliverMessage(m, trace); !done || network.attempts != attempts || m.Status != domain.Failed || m.ErrorMessage != domain.ConnectionGuidance(code) {
				t.Fatal("expiry lost accurate recovery guidance", m)
			}
			m.Status, m.CreatedAt = domain.Sending, time.Now().UnixMilli()
			network.failure = nil
			if done, _ := service.DeliverMessage(m, trace); !done || m.Status != domain.Delivered || m.ErrorCode != "" || m.ErrorMessage != "" || m.Body != "keep body" || m.ID != "keep-id" {
				t.Fatal("successful retry retained stale guidance or changed content", m)
			}
		})
	}
}

func TestCompatibilityGuidanceSurvivesHistoryRestartAndScannerExpiry(t *testing.T) {
	dir := t.TempDir()
	store := newStore(dir, newWSHub())
	m := &domain.MessagePayload{ID: "retained", To: "peer", TargetPeerID: "peer", Type: "text", Body: "keep history", Outgoing: true, Status: domain.Sending, CreatedAt: time.Now().Add(-31 * time.Second).UnixMilli(), ErrorCode: "SECURE_CONNECTION_FAILED"}
	store.AddMessage("peer", m)
	stopTestPersistence(store.PersistenceWriter)
	restarted := newStore(dir, newWSHub())
	defer stopTestPersistence(restarted.PersistenceWriter)
	outbox := &OutboxService{Store: restarted, Publisher: restarted.WSHub}
	outbox.ProcessOutbox()
	got := restarted.GetMessages("peer")
	if len(got) != 1 || got[0].ID != m.ID || got[0].Body != m.Body || got[0].Status != domain.Failed || got[0].ErrorCode != m.ErrorCode || !strings.Contains(got[0].ErrorMessage, "secure connection was not established") {
		t.Fatal("restart/scanner lost explanation or original message", got)
	}
}
