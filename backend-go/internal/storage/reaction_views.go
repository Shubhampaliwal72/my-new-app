package storage

import (
	"sort"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) ReactionViews(peer, messageID string) []domain.ReactionView {
	target, _, err := s.ReactionEvidence(peer, messageID)
	if err != nil {
		return []domain.ReactionView{}
	}
	s.ProfileMu.RLock()
	self := s.Profile.DeviceID
	s.ProfileMu.RUnlock()
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	if s.SharedReactions == nil {
		return []domain.ReactionView{}
	}
	stored, ok := s.SharedReactions.Targets[target.Original]
	if !ok {
		return []domain.ReactionView{}
	}
	counts := map[string]int{}
	my := map[string]bool{}
	for key, state := range stored.Values {
		parts := strings.SplitN(key, ":", 2)
		if len(parts) != 2 || !state.Active {
			continue
		}
		counts[parts[1]]++
		if self != "" && parts[0] == strings.ToLower(self) {
			my[parts[1]] = true
		}
	}
	result := make([]domain.ReactionView, 0, len(counts))
	for emoji, count := range counts {
		result = append(result, domain.ReactionView{Emoji: emoji, Count: count, ReactedByMe: my[emoji]})
	}
	sort.Slice(result, func(i, j int) bool { return result[i].Emoji < result[j].Emoji })
	return result
}
