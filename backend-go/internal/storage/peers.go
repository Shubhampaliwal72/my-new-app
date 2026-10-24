package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

func (s *Store) IsSelfPeerLocked(ip string, port int, locals map[string]struct{}) bool {
	return s.Options.SelfCheck(s.Profile, ip, port, locals)
}

func (s *Store) IsSelfPeer(ip string, port int) bool {
	locals := s.Options.LocalIPv4()
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	return s.IsSelfPeerLocked(ip, port, locals)
}

func (s *Store) UpsertPeer(p *domain.Peer) bool {
	s.Mu.Lock()
	defer s.Mu.Unlock()

	existing, exists := s.Peers[p.ID]
	isNew := !exists || !domain.IsOnline(existing.Status)

	s.Peers[p.ID] = p
	return isNew
}

func (s *Store) GetOnlinePeers() []*domain.Peer {
	locals := s.Options.LocalIPv4()
	s.Mu.RLock()
	defer s.Mu.RUnlock()

	result := make([]*domain.Peer, 0)
	for _, p := range s.Peers {
		if domain.IsOnline(p.Status) && !s.IsSelfPeerLocked(p.IPAddress, p.TCPPort, locals) {
			result = append(result, p)
		}
	}
	return result
}

func (s *Store) GetAllPeers() []*domain.Peer {
	locals := s.Options.LocalIPv4()
	s.Mu.RLock()
	defer s.Mu.RUnlock()

	result := make([]*domain.Peer, 0)
	for _, p := range s.Peers {
		if !s.IsSelfPeerLocked(p.IPAddress, p.TCPPort, locals) {
			result = append(result, p)
		}
	}
	return result
}

// Registry mutation completes before socket cleanup can wait on transport.
func (s *Store) PruneStalePeers(timeout time.Duration) {
	s.Mu.Lock()
	now := time.Now().UnixMilli()
	cutoff := now - timeout.Milliseconds()
	changed := false
	var stale []string

	for _, p := range s.Peers {
		if domain.IsOnline(p.Status) && p.LastSeenEpochMs < cutoff {
			p.Status = "OFFLINE"
			changed = true
			stale = append(stale, p.ID, fmt.Sprintf("%s:%d", p.IPAddress, p.TCPPort))
		}
	}
	s.Mu.Unlock()
	if s.Pool != nil {
		for _, target := range stale {
			s.Pool.Remove(target)
		}
	}

	if changed {
		s.WSHub.BroadcastTopic("/topic/peers", s.GetAllPeers())
	}
}

func (s *Store) SetPeerOffline(peerID string) {
	s.Mu.Lock()
	changed := false
	cleanTarget := strings.Split(peerID, ":")[0]
	for id, p := range s.Peers {
		if id == peerID || p.IPAddress == cleanTarget || p.ID == peerID {
			if !domain.IsOffline(p.Status) {
				p.Status = "OFFLINE"
				changed = true
			}
		}
	}
	s.Mu.Unlock()
	if changed {
		s.WSHub.BroadcastTopic("/topic/peers", s.GetAllPeers())
	}
}
