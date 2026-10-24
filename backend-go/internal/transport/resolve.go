package transport

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strconv"
	"strings"
)

func (t *Service) Prewarm(targetPeerID string) {
	peer, targetAddr, err := t.ResolveTargetPeer(targetPeerID)
	if err == nil && peer != nil {
		t.Pool.Prewarm(targetPeerID, targetAddr)
	}
}

func (t *Service) ResolveTargetPeer(targetPeerID string) (*domain.Peer, string, error) {
	t.Store.View().PeerMu.RLock()
	peer, exists := t.Store.View().Peers[targetPeerID]
	if !exists {
		for _, p := range t.Store.View().Peers {
			if p.IPAddress == targetPeerID || p.ID == targetPeerID || p.DisplayName == targetPeerID {
				peer = p
				exists = true
				break
			}
		}
	}
	t.Store.View().PeerMu.RUnlock()

	if !exists {
		parts := strings.Split(targetPeerID, ":")
		if len(parts) == 2 {
			port, _ := strconv.Atoi(parts[1])
			if port <= 0 {
				port = t.Cfg.TCPPort
			}
			peer = &domain.Peer{
				ID:        targetPeerID,
				IPAddress: parts[0],
				TCPPort:   port,
			}
		} else if len(parts) == 1 && net.ParseIP(targetPeerID) != nil {
			peer = &domain.Peer{
				ID:        fmt.Sprintf("%s:%d", targetPeerID, t.Cfg.TCPPort),
				IPAddress: targetPeerID,
				TCPPort:   t.Cfg.TCPPort,
			}
		} else {
			return nil, "", fmt.Errorf("peer not found with ID: %s", targetPeerID)
		}
	}

	targetAddr := net.JoinHostPort(peer.IPAddress, strconv.Itoa(peer.TCPPort))
	return peer, targetAddr, nil
}
