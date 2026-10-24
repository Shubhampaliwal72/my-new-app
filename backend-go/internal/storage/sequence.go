package storage

import "github.com/yourname/messenger-backend/internal/domain"

import ()

func (s *Store) GetNextSeq(peerID string) uint64 {
	s.SeqMu.Lock()
	defer s.SeqMu.Unlock()
	if s.SeqNums == nil {
		s.SeqNums = make(map[string]uint64)
	}
	s.SeqNums[peerID]++
	return s.SeqNums[peerID]
}

func (s *Store) RecordHopTiming(hop domain.HopTimings) {
	s.HopMu.Lock()
	defer s.HopMu.Unlock()
	s.RecentHops = append(s.RecentHops, hop)
	if len(s.RecentHops) > s.Options.HopCapacity {
		s.RecentHops = s.RecentHops[len(s.RecentHops)-s.Options.HopCapacity:]
	}
}

func (s *Store) GetRecentHops() []domain.HopTimings {
	s.HopMu.RLock()
	defer s.HopMu.RUnlock()
	copied := make([]domain.HopTimings, len(s.RecentHops))
	copy(copied, s.RecentHops)
	return copied
}

func (s *Store) GetLastHop() *domain.HopTimings {
	s.HopMu.RLock()
	defer s.HopMu.RUnlock()
	if len(s.RecentHops) == 0 {
		return nil
	}
	last := s.RecentHops[len(s.RecentHops)-1]
	return &last
}
