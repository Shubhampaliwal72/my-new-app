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
	if t.Security != nil {
		if address, ok := t.Security.Route(targetPeerID); ok {
			host, port, _ := net.SplitHostPort(address)
			n, _ := strconv.Atoi(port)
			peer := t.Store.View().PeerRegistry.Snapshot()[targetPeerID]
			if peer == nil {
				peer = &domain.Peer{ID: targetPeerID, DisplayName: targetPeerID}
			}
			copy := *peer
			copy.IPAddress = host
			copy.TCPPort = n
			return &copy, address, nil
		}
	}
	peer, exists := t.Store.View().PeerRegistry.Lookup(targetPeerID)

	if !exists {
		parts := strings.Split(targetPeerID, ":")
		if len(parts) == 2 {
			port, _ := strconv.Atoi(parts[1])
			if port <= 0 || port > 65535 || net.ParseIP(parts[0]) == nil {
				return nil, "", fmt.Errorf("invalid target address")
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
