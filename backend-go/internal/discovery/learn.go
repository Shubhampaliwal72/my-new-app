package discovery

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

// KNOWN-DEFECT: inbound identity assumes the local TCP port, not the peer's advertised port (fix in Step 3).
func (t *LearnFromTCP) RegisterTCPPeer(remoteIP, displayName string) string {
	if remoteIP == "" || t.Store.IsSelfPeer(remoteIP, t.Cfg.TCPPort) {
		return ""
	}
	canonicalPeerID := fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
	if displayName == "" {
		displayName = fmt.Sprintf("Peer (%s)", remoteIP)
	}
	t.Store.View().PeerMu.Lock()
	if p, ok := t.Store.View().Peers[canonicalPeerID]; ok {
		p.Status = "ONLINE"
		p.LastSeenEpochMs = time.Now().UnixMilli()
		if displayName != "" && !strings.HasPrefix(displayName, "Peer (") {
			p.DisplayName = displayName
		}
	} else {
		t.Store.View().Peers[canonicalPeerID] = &domain.Peer{
			ID:              canonicalPeerID,
			DisplayName:     displayName,
			IPAddress:       remoteIP,
			TCPPort:         t.Cfg.TCPPort,
			Status:          "ONLINE",
			LastSeenEpochMs: time.Now().UnixMilli(),
		}
	}
	t.Store.View().PeerMu.Unlock()
	return canonicalPeerID
}
func (s *LearnFromTCP) Discover(ctx context.Context, request Request) *domain.Peer {
	id := s.RegisterTCPPeer(request.RemoteIP, request.DisplayName)
	if id == "" {
		return nil
	}
	return &domain.Peer{ID: id}
}
