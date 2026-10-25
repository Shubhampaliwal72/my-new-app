package integration

import "testing"

func Test3AEqualContentDifferentIDsAreStored(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	for _, id := range []string{"first-ok", "second-ok"} {
		store.AddMessage("peer", &MessagePayload{ID: id, From: "peer", Body: "ok", Timestamp: 1, Status: "DELIVERED"})
	}
	if n := len(store.GetMessages("peer")); n != 2 {
		t.Fatalf("h: stored %d identical-text messages with distinct IDs, want 2", n)
	}
}
func Test3AStoredStateCannotBeDowngradedViaAliases(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	store.AddMessage("peer", &MessagePayload{ID: "read", Outgoing: true, Status: "READ"})
	candidate := store.GetMessages("peer")[0]
	candidate.Status = "SENDING"
	store.UpdateMessage(candidate)
	if got := store.GetMessages("peer")[0].Status; got != "READ" {
		t.Fatalf("k: READ downgraded through an escaped pointer to %s", got)
	}
}
