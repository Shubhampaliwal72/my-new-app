package storage

import "github.com/yourname/messenger-backend/internal/domain"

// Local tombstones are HTTP/history state, never LAN deletion commands.
func (s *Store) LocalHistory(peerID string) []*domain.MessagePayload {
	messages := s.GetMessages(peerID)
	keys := []string{peerID}
	if peer, ok := s.PeerRegistry.Lookup(peerID); ok {
		keys = append(keys, peer.ID)
		keys = append(keys, peer.Aliases...)
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	seen := make(map[string]bool)
	for _, key := range keys {
		for id, at := range s.DeletedMessages[key] {
			if !seen[id] {
				messages = append(messages, &domain.MessagePayload{ID: id, Type: "text", From: "local", To: peerID, Body: "", Timestamp: at, DeletedAt: at, Outgoing: true, Status: "FAILED"})
				seen[id] = true
			}
		}
	}
	return messages
}

func (s *Store) HasMessageInConversation(peerID, id string) bool {
	keys := []string{peerID}
	if peer, ok := s.PeerRegistry.Lookup(peerID); ok {
		keys = append(keys, peer.ID)
		keys = append(keys, peer.Aliases...)
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	for _, key := range keys {
		for _, message := range s.Messages[key] {
			if message.ID == id {
				return true
			}
		}
	}
	return false
}
