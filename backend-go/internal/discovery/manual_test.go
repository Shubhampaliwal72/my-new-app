package discovery

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
)

type manualFixtureStore struct {
	state *domain.State
	self  *domain.Peer
}

func (s *manualFixtureStore) View() *domain.State            { return s.state }
func (s *manualFixtureStore) UpsertPeer(p *domain.Peer) bool { return s.state.PeerRegistry.Put(p) }
func (s *manualFixtureStore) GetSelfPeer() *domain.Peer      { return s.self }
func (s *manualFixtureStore) GetActiveIP() string            { return s.self.IPAddress }
func (s *manualFixtureStore) IsSelfPeer(string, int) bool    { return false }
func (s *manualFixtureStore) PruneStalePeers(time.Duration)  {}
func (s *manualFixtureStore) GetAllPeers() []*domain.Peer {
	snapshot := s.state.PeerRegistry.Snapshot()
	peers := make([]*domain.Peer, 0, len(snapshot))
	for _, peer := range snapshot {
		peers = append(peers, peer)
	}
	return peers
}

type manualFixturePublisher struct {
	mu    sync.Mutex
	calls int
}

func (p *manualFixturePublisher) BroadcastTopic(string, interface{}) {
	p.mu.Lock()
	p.calls++
	p.mu.Unlock()
}

func (p *manualFixturePublisher) count() int {
	p.mu.Lock()
	defer p.mu.Unlock()
	return p.calls
}

func TestManualPeerRemainsOfflineUntilTCPProbeSucceeds(t *testing.T) {
	probeStarted := make(chan struct{})
	allowProbe := make(chan struct{})
	store := &manualFixtureStore{
		state: &domain.State{InstanceID: "test-instance"},
		self:  &domain.Peer{ID: "self", IPAddress: "192.168.4.2", TCPPort: 8889},
	}
	publisher := &manualFixturePublisher{}
	manager := &Manager{
		Cfg: config.Config{TCPPort: 8889}, Store: store, Publisher: publisher,
		Prober: ProbeFunc(func(string, int, time.Duration, *domain.Peer, string) (bool, string) {
			close(probeStarted)
			<-allowProbe
			return true, "Studio PC"
		}),
	}
	strategy := &ManualStrategy{Manager: manager}

	returned := strategy.Discover(context.Background(), Request{Manual: domain.ManualPeerRequest{
		IPAddress: "10.40.2.7", TCPPort: 8889, DisplayName: "Studio PC",
	}})
	if returned == nil || returned.Status != "OFFLINE" {
		t.Fatalf("manual entry should not claim reachability before probing: %#v", returned)
	}
	select {
	case <-probeStarted:
	case <-time.After(time.Second):
		t.Fatal("TCP probe did not start")
	}
	if got := store.state.PeerRegistry.Snapshot()[returned.ID].Status; got != "OFFLINE" {
		t.Fatalf("stored peer status before probe = %q, want OFFLINE", got)
	}
	close(allowProbe)
	waitManualStatus(t, store, returned.ID, "ONLINE")
	if got := publisher.count(); got != 1 {
		t.Fatalf("successful probe should publish refreshed peer list once; got %d", got)
	}
}

func TestManualPeerFailedProbeRemainsOffline(t *testing.T) {
	probeDone := make(chan struct{})
	store := &manualFixtureStore{
		state: &domain.State{InstanceID: "test-instance"},
		self:  &domain.Peer{ID: "self", IPAddress: "192.168.4.2", TCPPort: 8889},
	}
	manager := &Manager{
		Cfg: config.Config{TCPPort: 8889}, Store: store,
		Prober: ProbeFunc(func(string, int, time.Duration, *domain.Peer, string) (bool, string) {
			close(probeDone)
			return false, ""
		}),
	}
	strategy := &ManualStrategy{Manager: manager}
	peer := strategy.Discover(context.Background(), Request{Manual: domain.ManualPeerRequest{
		IPAddress: "10.40.2.7", TCPPort: 8889, DisplayName: "Studio PC",
	}})
	select {
	case <-probeDone:
	case <-time.After(time.Second):
		t.Fatal("TCP probe did not complete")
	}
	if got := store.state.PeerRegistry.Snapshot()[peer.ID].Status; got != "OFFLINE" {
		t.Fatalf("failed probe status = %q, want OFFLINE", got)
	}
}

func waitManualStatus(t *testing.T, store *manualFixtureStore, id, status string) {
	t.Helper()
	deadline := time.Now().Add(time.Second)
	for time.Now().Before(deadline) {
		if peer := store.state.PeerRegistry.Snapshot()[id]; peer != nil && peer.Status == status {
			return
		}
		time.Sleep(time.Millisecond)
	}
	peer := store.state.PeerRegistry.Snapshot()[id]
	t.Fatalf("manual peer status = %#v, want %q", peer, status)
}
