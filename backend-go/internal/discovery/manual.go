package discovery

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// KNOWN-DEFECT: the background probe can mutate the returned peer during HTTP encoding (fix in Step 3).
func (s *ManualStrategy) Discover(ctx context.Context, request Request) *domain.Peer {
	req := request.Manual
	cfg := s.Manager.Cfg
	store := s.Manager.Store
	udpService := s.Manager
	if req.TCPPort == 0 {
		req.TCPPort = cfg.TCPPort
	}
	peerID := fmt.Sprintf("%s:%d", req.IPAddress, req.TCPPort)
	peer := &domain.Peer{
		ID:          peerID,
		DisplayName: req.DisplayName,
		IPAddress:   req.IPAddress,
		TCPPort:     req.TCPPort,
		Status:      "OFFLINE",
	}
	// Keep a known liveness observation when the same endpoint is added again;
	// otherwise the explicit TCP probe below is the first evidence of reachability.
	if existing, ok := store.View().Lookup(peerID); ok {
		peer.Status = existing.Status
		peer.LastSeenEpochMs = existing.LastSeenEpochMs
	}
	store.UpsertPeer(peer)
	udpService.SendDirectPresence(req.IPAddress, "HELLO")

	go func() {
		self := store.GetSelfPeer()
		if ok, name := s.Manager.Prober.ProbeTCP(req.IPAddress, req.TCPPort, config.FreshDialTimeout, self, store.View().InstanceID); ok {
			store.View().PeerMu.Lock()
			if p, ok := store.View().Peers[peerID]; ok {
				p.Status = "ONLINE"
				p.LastSeenEpochMs = time.Now().UnixMilli()
				if name != "" {
					p.DisplayName = name
				}
			}
			store.View().PeerMu.Unlock()
			s.Manager.Publisher.BroadcastTopic("/topic/peers", store.GetAllPeers())
		}
	}()

	return peer
}
