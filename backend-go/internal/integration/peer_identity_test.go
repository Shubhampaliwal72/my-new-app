package integration

import (
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func TestPeerAddressReplacementHasOneLiveEntry(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	store.UpsertPeer(&Peer{ID: "172.20.10.4:8889", IPAddress: "172.20.10.4", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", DisplayName: "Desktop", Status: "OFFLINE", LastSeenEpochMs: 1})
	store.UpsertPeer(&Peer{ID: "192.0.2.7:8889", IPAddress: "192.0.2.7", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", DisplayName: "Desktop", Status: "ONLINE", LastSeenEpochMs: 2})
	peers := store.GetAllPeers()
	if len(peers) != 1 || peers[0].ID != "192.0.2.7:8889" || peers[0].Status != "ONLINE" {
		t.Fatalf("one device has conflicting rows: %+v", peers)
	}
	if len(store.PeerRegistry.Snapshot()) != 2 {
		t.Fatal("historical address metadata was deleted")
	}
}
func TestTCPRefreshPreservesDiscoveryHostname(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	id := "192.0.2.7:12346"
	store.UpsertPeer(&Peer{ID: id, IPAddress: "192.0.2.7", TCPPort: 12346, Hostname: "DESKTOP-REMOTE", DisplayName: "Desktop", Status: "ONLINE"})
	learner := &discovery.LearnFromTCP{Store: store, Cfg: Config{TCPPort: 8889}}
	learner.LearnTCP("192.0.2.7", domain.MessagePayload{From: "Desktop", TCPPort: 12346})
	if got := store.PeerRegistry.Snapshot()[id].Hostname; got != "DESKTOP-REMOTE" {
		t.Fatalf("TCP liveness erased discovery hostname: %q", got)
	}
}
func TestReplacedAddressKeepsConversationHistoryAndResolvesLiveRoute(t *testing.T) {
	store, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	oldID, newID := "172.20.10.4:8889", "192.0.2.7:8889"
	for _, p := range []*Peer{{ID: oldID, IPAddress: "172.20.10.4", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", Status: "OFFLINE", LastSeenEpochMs: 1}, {ID: newID, IPAddress: "192.0.2.7", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", Status: "ONLINE", LastSeenEpochMs: 2}} {
		store.UpsertPeer(p)
	}
	store.AddMessage(oldID, &MessagePayload{ID: "old-history", Body: "before move", Status: "READ", Timestamp: 1})
	store.AddMessage(newID, &MessagePayload{ID: "new-history", Body: "after move", Status: "READ", Timestamp: 2})
	if got := len(store.GetMessages(newID)); got != 2 {
		t.Fatalf("moved device history split across addresses: got %d messages", got)
	}
	peer, addr, err := sender.Transport.ResolveTargetPeer(oldID)
	if err != nil || addr != newID || peer.ID != newID {
		t.Fatalf("stale address did not resolve to live route: %s %v", addr, err)
	}
}
func TestEqualNamesDoNotCollapseDistinctLiveDevices(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	for _, host := range []string{"PC-A", "PC-B"} {
		store.UpsertPeer(&Peer{ID: host, IPAddress: "192.0.2.7", TCPPort: 8889, Hostname: host, DisplayName: "Same name", Status: "ONLINE"})
	}
	if len(store.GetAllPeers()) != 2 {
		t.Fatal("display name was used as device identity")
	}
}

func TestLegacyTCPAddressWithoutHostnameIsLinkedToDiscoveredDevice(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	store.UpsertPeer(&Peer{ID: "172.20.10.4:8889", IPAddress: "172.20.10.4", TCPPort: 8889, DisplayName: "DESKTOP-REMOTE", Status: "OFFLINE", LastSeenEpochMs: 1})
	store.UpsertPeer(&Peer{ID: "192.0.2.7:8889", IPAddress: "192.0.2.7", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", DisplayName: "DESKTOP-REMOTE", Status: "ONLINE", LastSeenEpochMs: 2})
	peers := store.GetAllPeers()
	if len(peers) != 1 || len(peers[0].Aliases) != 1 {
		t.Fatalf("legacy hostname-free address remains duplicated: %+v", peers)
	}
}

func TestAddressAliasesReadAndClearWithoutTouchingAnotherDevice(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	oldID, newID := "172.20.10.4:8889", "192.0.2.7:8889"
	store.UpsertPeer(&Peer{ID: oldID, IPAddress: "172.20.10.4", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", Status: "OFFLINE", LastSeenEpochMs: 1})
	store.UpsertPeer(&Peer{ID: newID, IPAddress: "192.0.2.7", TCPPort: 8889, Hostname: "DESKTOP-REMOTE", Status: "ONLINE", LastSeenEpochMs: 2})
	for _, id := range []string{oldID, newID, "172.20.10.40:8889"} {
		store.AddMessage(id, &MessagePayload{ID: id, Status: "DELIVERED"})
	}
	store.MarkRead(newID)
	for _, m := range store.GetMessages(newID) {
		if m.Status != "READ" {
			t.Fatal("alias history was not marked read")
		}
	}
	store.ClearMessages(newID)
	if len(store.GetMessages(newID)) != 0 || len(store.GetMessages("172.20.10.40:8889")) != 1 {
		t.Fatal("clear did not follow exact address aliases")
	}
}
