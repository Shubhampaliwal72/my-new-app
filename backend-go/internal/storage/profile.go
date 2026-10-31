package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (s *Store) ActiveIPLocked() string { return s.Profile.ActiveIP() }

func (s *Store) GetActiveIP() string {
	s.ProfileMu.RLock()
	defer s.ProfileMu.RUnlock()
	return s.ActiveIPLocked()
}

func (s *Store) UpdateActiveIP(ip string) {
	s.ProfileMu.Lock()
	s.Profile.AutoDetectedIP = ip
	if s.Profile.ManualIPOverride == "" {
		s.Profile.IPAddress = ip
	}
	s.ProfileMu.Unlock()
	if s.Pool != nil {
		s.Pool.ResetAll()
	}
	s.WSHub.BroadcastTopic("/topic/profile", s.GetSelfPeer())
}

func (s *Store) GetSelfPeer() *domain.Peer {
	s.ProfileMu.RLock()
	defer s.ProfileMu.RUnlock()
	activeIP := s.ActiveIPLocked()
	return &domain.Peer{
		DeviceID:         s.Profile.DeviceID,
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
