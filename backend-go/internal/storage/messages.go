package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func cloneMessage(m *domain.MessagePayload) *domain.MessagePayload {
	if m == nil {
		return nil
	}
	copy := *m
	return &copy
}

// InsertMemory atomically deduplicates by ID and inserts an owned value.
// It performs no publishing or persistence work before the receiver's ACK.
func (s *Store) InsertMemory(target string, msg *domain.MessagePayload) bool {
	s.Mu.Lock()
	defer s.Mu.Unlock()
	for _, list := range s.Messages {
		for _, existing := range list {
			if existing.ID == msg.ID {
				return false
			}
		}
	}
	s.Messages[target] = append(s.Messages[target], cloneMessage(msg))
	return true
}

func (s *Store) PublishStored(msg *domain.MessagePayload) {
	s.Diagnostics.Lookup(msg).Mark("stored_in_memory", "memory insertion completed; ACK does not imply disk or UI delivery")
	s.WSHub.BroadcastTopic("/topic/messages", cloneMessage(msg))
	s.NotifySave()
}

func (s *Store) AddMessage(target string, msg *domain.MessagePayload) {
	if s.InsertMemory(target, msg) {
		s.PublishStored(msg)
	}
}

func (s *Store) GetMessages(peerID string) []*domain.MessagePayload {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	list := s.Messages[peerID]
	if len(list) == 0 {
		clean := strings.Split(peerID, ":")[0]
		for key, messages := range s.Messages {
			if strings.Split(key, ":")[0] == clean {
				list = messages
				break
			}
		}
	}
	result := make([]*domain.MessagePayload, 0, len(list))
	for _, m := range list {
		result = append(result, cloneMessage(m))
	}
	return result
}

// A delayed response must never undo a later READ or DELIVERED state.
func (s *Store) UpdateMessage(msg *domain.MessagePayload) {
	if msg == nil || msg.ID == "" {
		return
	}
	s.Mu.Lock()
	for _, list := range s.Messages {
		for _, stored := range list {
			if stored.ID == msg.ID {
				if domain.CanTransition(stored.Status, msg.Status) {
					stored.Status = msg.Status
					stored.ErrorMessage = msg.ErrorMessage
					stored.AttemptCount = msg.AttemptCount
					stored.NextRetryTime = msg.NextRetryTime
					if msg.Seq > 0 {
						stored.Seq = msg.Seq
					}
				}
				s.Mu.Unlock()
				s.NotifySave()
				return
			}
		}
	}
	s.Mu.Unlock()
}
