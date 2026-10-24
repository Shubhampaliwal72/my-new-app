package storage

import "github.com/yourname/messenger-backend/internal/domain"

import (
	"fmt"
	"time"
)

func (s *Store) ActiveIPLocked() string {
	if s.Profile.ManualIPOverride != "" {
		return s.Profile.ManualIPOverride
	}
	if s.Profile.AutoDetectedIP != "" && s.Profile.AutoDetectedIP != "127.0.0.1" {
		return s.Profile.AutoDetectedIP
	}
	return s.Profile.IPAddress
}

func (s *Store) GetActiveIP() string {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	return s.ActiveIPLocked()
}

func (s *Store) UpdateActiveIP(ip string) {
	s.Mu.Lock()
	s.Profile.AutoDetectedIP = ip
	if s.Profile.ManualIPOverride == "" {
		s.Profile.IPAddress = ip
	}
	s.Mu.Unlock()
	if s.Pool != nil {
		s.Pool.ResetAll()
	}
	s.WSHub.BroadcastTopic("/topic/profile", s.GetSelfPeer())
}

func (s *Store) GetSelfPeer() *domain.Peer {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	activeIP := s.ActiveIPLocked()
	return &domain.Peer{
		ID:               fmt.Sprintf("%s:%d", activeIP, s.Profile.TCPPort),
		DisplayName:      s.Profile.DisplayName,
		IPAddress:        activeIP,
		TCPPort:          s.Profile.TCPPort,
		Status:           "ONLINE",
		LastSeenEpochMs:  time.Now().UnixMilli(),
		Hostname:         s.Profile.Hostname,
		AutoDetectedIP:   s.Profile.AutoDetectedIP,
		ManualIPOverride: s.Profile.ManualIPOverride,
	}
}
