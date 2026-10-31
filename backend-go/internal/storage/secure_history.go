package storage

import "github.com/yourname/messenger-backend/internal/domain"

func (s *Store) markSecureRead(peer string) {
	s.Mu.Lock()
	changed := false
	for _, message := range s.Messages[peer] {
		if !message.Outgoing && domain.CanTransition(message.Status, "READ") {
			message.Status = "READ"
			changed = true
		}
	}
	s.Mu.Unlock()
	if changed {
		s.NotifySave()
		s.WSHub.BroadcastTopic("/topic/peers", s.GetAllPeers())
	}
}
