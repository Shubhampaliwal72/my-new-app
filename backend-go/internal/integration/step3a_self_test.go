package integration

import (
	"testing"
	"time"
)

func Test3ADifferentListenPortDoesNotEnumerateAdapters(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	release := make(chan struct{})
	defer close(release)
	store.Options.LocalIPv4 = func() map[string]struct{} { <-release; return map[string]struct{}{} }
	done := make(chan bool, 1)
	go func() { done <- store.IsSelfPeer("127.0.0.1", store.Profile.TCPPort+1) }()
	select {
	case self := <-done:
		if self {
			t.Fatal("different listening port is not this instance")
		}
	case <-time.After(100 * time.Millisecond):
		t.Fatal("self filter waited for adapter enumeration despite a different listening port")
	}
}
