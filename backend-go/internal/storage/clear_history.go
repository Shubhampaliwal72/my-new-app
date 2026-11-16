package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
)

// The local action read lock makes content and its clear boundary one view.
func (s *Store) ScopedHistory(peer string) domain.ScopedHistory {
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	list := s.localMessageHistory(peer)
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	return domain.ScopedHistory{Messages: list, Epoch: s.Clear.Epoch, Through: strconv.FormatUint(s.Clear.Cleared[peer], 10)}
}
