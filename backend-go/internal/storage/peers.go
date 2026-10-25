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
	s.ProfileMu.RLock()
	profile := s.Profile
	s.ProfileMu.RUnlock()
	// Two instances on different listening ports cannot be the same instance.
	// Avoid potentially slow OS adapter enumeration in this decisive case.
	if port != 0 && port != profile.TCPPort {
		return false
	}
	locals := s.Options.LocalIPv4()
	return s.Options.SelfCheck(profile, ip, port, locals)
}

func (s *Store) UpsertPeer(p *domain.Peer) bool { return s.PeerRegistry.Put(p) }
func (s *Store) GetOnlinePeers() []*domain.Peer { return s.peerList(true) }
func (s *Store) GetAllPeers() []*domain.Peer    { return s.peerList(false) }
func (s *Store) peerList(onlineOnly bool) []*domain.Peer {
	locals := s.Options.LocalIPv4()
	s.ProfileMu.RLock()
	profile := s.Profile
	s.ProfileMu.RUnlock()
	result := make([]*domain.Peer, 0)
	for _, p := range s.PeerRegistry.Snapshot() {
		if (!onlineOnly || domain.IsOnline(p.Status)) && !s.Options.SelfCheck(profile, p.IPAddress, p.TCPPort, locals) {
			result = append(result, p)
		}
	}
	return result
}

// Registry mutation completes before socket cleanup can wait on transport.
func (s *Store) PruneStalePeers(timeout time.Duration) {
	s.PeerMu.Lock()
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
	s.PeerMu.Unlock()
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
	s.PeerMu.Lock()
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
	s.PeerMu.Unlock()
	if changed {
		s.WSHub.BroadcastTopic("/topic/peers", s.GetAllPeers())
	}
}
