package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

func (s *Store) GetMessagesPaged(peerID string, beforeSeq uint64, beforeTimestamp int64, limit int) []*domain.MessagePayload {
	if limit <= 0 {
		limit = s.Options.HistoryPage
	}
	all := s.GetMessages(peerID)
	if len(all) == 0 {
		return []*domain.MessagePayload{}
	}

	var filtered []*domain.MessagePayload
	if beforeSeq > 0 {
		for _, m := range all {
			if m.Seq < beforeSeq {
				filtered = append(filtered, m)
			}
		}
	} else if beforeTimestamp > 0 {
		for _, m := range all {
			if m.Timestamp < beforeTimestamp {
				filtered = append(filtered, m)
			}
		}
	} else {
		filtered = all
	}

	if len(filtered) <= limit {
		return filtered
	}
	// Return the latest `limit` messages before the cutoff in chronological order
	return filtered[len(filtered)-limit:]
}

func (s *Store) DeleteMessage(peerID, messageID string) bool {
	keys := map[string]bool{peerID: true}
	if peer, ok := s.PeerRegistry.Lookup(peerID); ok {
		keys[peer.ID] = true
		for _, alias := range peer.Aliases {
			keys[alias] = true
		}
	}
	s.Mu.Lock()
	deleted := false
	if s.DeletedMessages == nil {
		s.DeletedMessages = make(map[string]map[string]int64)
	}
	for key := range keys {
		list := s.Messages[key]
		keep := make([]*domain.MessagePayload, 0, len(list))
		for _, message := range list {
			if message.ID == messageID {
				deleted = true
				if s.DeletedMessages[key] == nil {
					s.DeletedMessages[key] = make(map[string]int64)
				}
				s.DeletedMessages[key][messageID] = time.Now().UnixMilli()
				delete(s.LocalEdits[key], messageID)
			} else {
				keep = append(keep, message)
			}
		}
		if len(list) > 0 {
			s.Messages[key] = keep
		}
	}
	s.Mu.Unlock()
	if deleted {
		s.NotifySave()
	}
	return deleted
}

func (s *Store) RetryMessage(peerID, messageID string) (*domain.MessagePayload, error) {
	s.Mu.Lock()
	var targetMsg *domain.MessagePayload
	cleanPeerIP := strings.Split(peerID, ":")[0]
	for k, list := range s.Messages {
		if k == peerID || strings.Split(k, ":")[0] == cleanPeerIP {
			for _, m := range list {
				if m.ID == messageID {
					targetMsg = m
					break
				}
			}
		}
		if targetMsg != nil {
			break
		}
	}

	if targetMsg == nil {
		s.Mu.Unlock()
		return nil, fmt.Errorf("message %s not found", messageID)
	}

	if !domain.CanTransition(targetMsg.Status, "SENDING") {
		s.Mu.Unlock()
		return nil, fmt.Errorf("message %s cannot be retried from %s", messageID, targetMsg.Status)
	}
	targetMsg.Status = "SENDING"
	targetMsg.ErrorMessage = ""
	targetMsg.CreatedAt = time.Now().UnixMilli()
	targetMsg.NextRetryTime = time.Now().UnixMilli()
	targetMsg.AttemptCount = 0
	targetMsg = cloneMessage(targetMsg)
	s.Mu.Unlock()

	s.NotifySave()
	s.WSHub.BroadcastTopic("/topic/messages", targetMsg)
	if s.Outbox != nil {
		s.Outbox.Trigger()
	}
	return targetMsg, nil
}

func (s *Store) MarkRead(peerID string) {
	if s.StrictIdentity {
		s.markSecureRead(peerID)
		return
	}
	peers := s.PeerRegistry.Snapshot()
	resolved, _ := s.PeerRegistry.Lookup(peerID)
	s.Mu.Lock()
	cleanPeerIP := strings.Split(peerID, ":")[0]
	targetKeys := map[string]bool{peerID: true, cleanPeerIP: true}
	if resolved != nil {
		targetKeys[resolved.ID] = true
		for _, alias := range resolved.Aliases {
			targetKeys[alias] = true
		}
	}
	if p, ok := peers[peerID]; ok {
		targetKeys[p.ID] = true
		targetKeys[p.IPAddress] = true
		targetKeys[p.DisplayName] = true
	} else {
		for _, p := range peers {
			if p.IPAddress == cleanPeerIP || p.DisplayName == peerID || p.Hostname == peerID {
				targetKeys[p.ID] = true
				targetKeys[p.IPAddress] = true
				targetKeys[p.DisplayName] = true
			}
		}
	}

	changed := false
	for k, list := range s.Messages {
		kClean := strings.Split(k, ":")[0]
		if targetKeys[k] || targetKeys[kClean] {
			for _, m := range list {
				if !m.Outgoing && !domain.IsRead(m.Status) && domain.CanTransition(m.Status, "READ") {
					m.Status = "READ"
					changed = true
				}
			}
		}
	}
	s.Mu.Unlock()
	if changed {
		s.NotifySave()
		s.WSHub.BroadcastTopic("/topic/peers", s.GetAllPeers())
	}
}

func (s *Store) ClearMessages(targetPeerID string) {
	targets := map[string]bool{targetPeerID: true}
	if peer, ok := s.PeerRegistry.Lookup(targetPeerID); ok {
		targets[peer.ID] = true
		for _, alias := range peer.Aliases {
			targets[alias] = true
		}
	}
	s.Mu.Lock()
	for k := range s.Messages {
		kClean := strings.Split(k, ":")[0]
		if targets[k] || targets[kClean] {
			delete(s.Messages, k)
			delete(s.LocalEdits, k)
		}
	}
	s.Mu.Unlock()
	s.NotifySave()
	s.WSHub.BroadcastTopic("/topic/messages/cleared", map[string]interface{}{
		"peerId": targetPeerID,
	})
}
