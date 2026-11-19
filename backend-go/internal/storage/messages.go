package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
	"strings"
)

func cloneMessage(m *domain.MessagePayload) *domain.MessagePayload {
	if m == nil {
		return nil
	}
	copy := *m
	copy.DeleteProvenance = domain.CopyDeleteOriginal(m.DeleteProvenance)
	if m.DeleteOrigin != nil {
		o := *m.DeleteOrigin
		copy.DeleteOrigin = &o
	}
	copy.EditProvenance = domain.CopyEditOriginal(m.EditProvenance)
	if m.EditOrigin != nil {
		o := *m.EditOrigin
		copy.EditOrigin = &o
	}
	copy.HistoryInstance = ""
	return &copy
}

// InsertMemory atomically deduplicates by ID and inserts an owned value.
// It performs no publishing or persistence work before the receiver's ACK.
func (s *Store) InsertMemory(target string, msg *domain.MessagePayload) bool {
	if !domain.IsConversationMessage(msg) {
		return false
	}
	s.Mu.Lock()
	defer s.Mu.Unlock()
	if s.withdrawnDirectLocked(msg) {
		return false
	}
	for key, deleted := range s.DeletedMessages {
		if s.StrictIdentity && key != target {
			continue
		}
		if strings.HasPrefix(key, "group:") {
			continue
		}
		if deleted[msg.ID] > 0 {
			return false
		}
	}
	for key, list := range s.Messages {
		if s.StrictIdentity && key != target {
			continue
		}
		for _, existing := range list {
			if existing.ID == msg.ID {
				return false
			}
		}
	}
	if !s.allocateInstanceLocked(target, msg.ID) {
		return false
	}
	s.Messages[target] = append(s.Messages[target], cloneMessage(msg))
	s.captureSharedOriginalLocked(target, msg.EditProvenance)
	s.captureDeleteEvidenceLocked(msg.DeleteProvenance)
	return true
}

func (s *Store) PublishStored(msg *domain.MessagePayload) {
	s.Mu.RLock()
	key := msg.TargetPeerID
	if !msg.Outgoing {
		key = msg.SenderPeerID
	}
	if key == "" {
		key = msg.To
	}
	msg.HistoryInstance = s.Clear.Instances[key][msg.ID]
	event := *msg // Owned local event; LAN encoding strips this local-only marker.
	s.Mu.RUnlock()
	s.Diagnostics.Lookup(msg).Mark("stored_in_memory", "memory insertion completed; ACK does not imply disk or UI delivery")
	s.WSHub.BroadcastTopic("/topic/messages", &event)
	s.NotifySave()
}

func (s *Store) AddMessage(target string, msg *domain.MessagePayload) {
	if s.InsertMemory(target, msg) {
		s.PublishStored(msg)
	}
}

func (s *Store) GetMessages(peerID string) []*domain.MessagePayload {
	keys := []string{peerID}
	if peer, ok := s.PeerRegistry.Lookup(peerID); ok {
		keys = append([]string{peer.ID}, peer.Aliases...)
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var list []*domain.MessagePayload
	seen := make(map[string]bool)
	for _, key := range keys {
		for _, m := range s.Messages[key] {
			if domain.IsConversationMessage(m) && !seen[m.ID] {
				list = append(list, m)
				seen[m.ID] = true
			}
		}
	}
	if len(keys) > 1 {
		sort.SliceStable(list, func(i, j int) bool { return list[i].Timestamp < list[j].Timestamp })
	}
	if len(list) == 0 && !s.StrictIdentity {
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
		if domain.IsConversationMessage(m) {
			copy := cloneMessage(m)
			for _, key := range keys {
				if row := s.Clear.Instances[key][m.ID]; row != "" {
					copy.HistoryInstance = row
					break
				}
			}
			result = append(result, copy)
		}
	}
	return result
}

// A delayed response must never undo a later READ or DELIVERED state.
func (s *Store) UpdateMessage(msg *domain.MessagePayload) {
	if msg == nil || msg.ID == "" {
		return
	}
	s.Mu.Lock()
	scope := msg.TargetPeerID
	if !msg.Outgoing {
		scope = msg.SenderPeerID
	}
	for key, list := range s.Messages {
		if s.StrictIdentity && (scope == "" || key != scope) {
			continue
		}
		for _, stored := range list {
			if stored.ID == msg.ID {
				msg.HistoryInstance = s.Clear.Instances[key][msg.ID]
				if domain.CanTransition(stored.Status, msg.Status) {
					retrying := stored.Outgoing && stored.Status == domain.Failed && msg.Status == domain.Sending && stored.TargetPeerID == msg.TargetPeerID
					stored.Status = msg.Status
					stored.ErrorMessage = msg.ErrorMessage
					stored.ErrorCode = msg.ErrorCode
					stored.AttemptCount = msg.AttemptCount
					stored.NextRetryTime = msg.NextRetryTime
					// The retry service validates an explicit saved-key reset before
					// this transition. Normal status updates cannot change recipients.
					if (stored.TargetDeviceID == "" || retrying) && msg.TargetDeviceID != "" {
						stored.TargetDeviceID = msg.TargetDeviceID
						stored.DeviceID = msg.DeviceID
						stored.PairingID = msg.PairingID
					}
					if msg.CreatedAt > 0 {
						stored.CreatedAt = msg.CreatedAt
					}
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
