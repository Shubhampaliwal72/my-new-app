package storage_test

import (
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestDirectDuplicateAndTombstoneScopesSurviveReload(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	s.PeerRegistry.StrictIdentity = true
	first, second := "192.0.2.11:9001", "192.0.2.12:9001"
	message := domain.MessagePayload{ID: "shared-id", Type: "text", Body: "original", Timestamp: 1}
	if !s.InsertMemory(first, &message) || !s.InsertMemory(second, &message) {
		t.Fatal("separate authenticated conversations cannot reuse an ID")
	}
	deleted := message
	deleted.ID = "locally-deleted-id"
	if !s.InsertMemory(first, &deleted) {
		t.Fatal("fixture insertion failed")
	}
	s.DeleteMessage(first, deleted.ID)
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	stopFeatureStore(s)
	reloaded := featureStore(t, dir)
	reloaded.PeerRegistry.StrictIdentity = true
	message.Body = "replay must not replace original"
	for _, peer := range []string{first, second} {
		if reloaded.InsertMemory(peer, &message) {
			t.Fatal("retained-history duplicate was inserted after restart")
		}
		history := reloaded.GetMessages(peer)
		if len(history) != 1 || history[0].Body != "original" {
			t.Fatal("duplicate changed original history")
		}
	}
	if reloaded.InsertMemory(first, &deleted) {
		t.Fatal("replayed content resurrected a retained tombstone")
	}
	if !reloaded.InsertMemory(second, &deleted) {
		t.Fatal("one conversation's tombstone suppressed another sender's message")
	}
}
