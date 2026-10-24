package integration

import (
	"testing"
	"time"
)

func Test3APeerRegistryIndependentOfMessageLock(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	t.Cleanup(func() { stopTestPersistence(store.PersistenceWriter) })
	store.Mu.Lock()
	done := make(chan struct{})
	go func() { store.UpsertPeer(&Peer{ID: "new-peer", Status: "ONLINE"}); close(done) }()
	defer func() { store.Mu.Unlock(); <-done }()
	select {
	case <-done:
	case <-time.After(200 * time.Millisecond):
		t.Fatal("registry: message/history lock prevented registration")
	}
}
