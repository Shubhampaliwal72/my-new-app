package storage

import "github.com/yourname/messenger-backend/internal/domain"

import (
	"fmt"
	"strings"
	"time"
)

func (s *Store) IsSelfPeerLocked(ip string, port int, localIPs map[string]struct{}) bool {
	if port != 0 && port != s.Profile.TCPPort {
		return false
	}
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return false
	}
	if _, ok := localIPs[ip]; ok {
		return true
	}
	activeIP := s.ActiveIPLocked()
	if strings.EqualFold(ip, activeIP) || strings.EqualFold(ip, s.Profile.AutoDetectedIP) {
		return true
	}
	return false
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
	isNew := !exists || existing.Status != "ONLINE"

	s.Peers[p.ID] = p
	return isNew
}

func (s *Store) GetOnlinePeers() []*domain.Peer {
	locals := s.Options.LocalIPv4()
	s.Mu.RLock()
	defer s.Mu.RUnlock()

	result := make([]*domain.Peer, 0)
	for _, p := range s.Peers {
		if p.Status == "ONLINE" && !s.IsSelfPeerLocked(p.IPAddress, p.TCPPort, locals) {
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

// KNOWN-DEFECT: Store.Mu is held while pool removal waits for network locks (fix in Step 3).
func (s *Store) PruneStalePeers(timeout time.Duration) {
	s.Mu.Lock()
	now := time.Now().UnixMilli()
	cutoff := now - timeout.Milliseconds()
	changed := false

	for _, p := range s.Peers {
		if p.Status == "ONLINE" && p.LastSeenEpochMs < cutoff {
			p.Status = "OFFLINE"
			changed = true
			if s.Pool != nil {
				s.Pool.Remove(p.ID)
				s.Pool.Remove(fmt.Sprintf("%s:%d", p.IPAddress, p.TCPPort))
			}
		}
	}
	s.Mu.Unlock()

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
			if p.Status != "OFFLINE" {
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
