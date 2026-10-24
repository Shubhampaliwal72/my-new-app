package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

// KNOWN-DEFECT: six-second content dedup can collapse distinct message IDs (fix in Step 3).
func (s *Store) AddMessage(targetPeerID string, msg *domain.MessagePayload) {
	trace := s.Diagnostics.Lookup(msg)
	defer trace.Mark("store_returned", "in-memory storage; disk flush is debounced separately")
	s.Mu.Lock()

	// Robust deduplication: prevent duplicate bubbles by checking ID or (from, to, body, timestamp < 6s)
	existing := s.Messages[targetPeerID]
	for idx, m := range existing {
		if m.ID == msg.ID {
			existing[idx] = msg
			s.Mu.Unlock()
			s.NotifySave()
			s.WSHub.BroadcastTopic("/topic/messages", msg)
			return
		}
		if m.From == msg.From && m.Body == msg.Body && m.Outgoing == msg.Outgoing {
			timeDiff := m.Timestamp - msg.Timestamp
			if timeDiff < 0 {
				timeDiff = -timeDiff
			}
			if timeDiff < s.Options.ContentWindowMS {
				if domain.HasStatus(msg.Status) {
					m.Status = msg.Status
				}
				if msg.ErrorMessage != "" {
					m.ErrorMessage = msg.ErrorMessage
				}
				s.Mu.Unlock()
				s.NotifySave()
				return
			}
		}
	}

	s.Messages[targetPeerID] = append(s.Messages[targetPeerID], msg)
	s.Mu.Unlock()

	s.NotifySave()
	trace.Mark("stored_in_memory", "disk notification queued, not yet durable")
	s.WSHub.BroadcastTopic("/topic/messages", msg)
}

func (s *Store) GetMessages(peerID string) []*domain.MessagePayload {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	msgs := s.Messages[peerID]
	if len(msgs) > 0 {
		return msgs
	}
	cleanPeerIP := strings.Split(peerID, ":")[0]
	for k, list := range s.Messages {
		if strings.Split(k, ":")[0] == cleanPeerIP || k == peerID {
			return list
		}
	}
	return []*domain.MessagePayload{}
}

// KNOWN-DEFECT: status assignments bypass the forward transition rule (fix in Step 3).
func (s *Store) UpdateMessage(msg *domain.MessagePayload) {
	if msg == nil || msg.ID == "" {
		return
	}
	s.Mu.Lock()
	defer s.Mu.Unlock()

	for _, list := range s.Messages {
		for _, m := range list {
			if m.ID == msg.ID {
				m.Status = msg.Status
				m.ErrorMessage = msg.ErrorMessage
				m.AttemptCount = msg.AttemptCount
				m.NextRetryTime = msg.NextRetryTime
				if msg.Seq > 0 {
					m.Seq = msg.Seq
				}
				s.NotifySave()
				return
			}
		}
	}
}
