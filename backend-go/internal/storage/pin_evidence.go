package storage

import (
	"fmt"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func pinOriginal(peer, id string, m *domain.MessagePayload) (domain.PinTargetState, bool) {
	target, ok := reactionOriginal(peer, id, m)
	if !ok || target.Original == "" {
		return domain.PinTargetState{}, false
	}
	return domain.PinTargetState{Original: target.Original, Scope: target.Scope, Peer: target.Peer, Conversation: target.Conversation, MessageID: target.MessageID, Author: target.Author, Recipient: target.Recipient, Group: domain.CopyGroupPointer(target.Group), Actors: map[string]domain.PinActorState{}}, true
}

func (s *Store) PinEvidence(peer, id string) (domain.PinTargetState, string, error) {
	if peer == "" || id == "" {
		return domain.PinTargetState{}, "", fmt.Errorf("message is not eligible for shared pins")
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var target domain.PinTargetState
	if strings.HasPrefix(peer, "group:") {
		groupID := strings.TrimPrefix(peer, "group:")
		record, ok := s.Groups[groupID]
		if !ok || record.Hidden || domain.GroupState(record) != "active" {
			return target, "", fmt.Errorf("group is not active")
		}
		for i := range record.Messages {
			m := record.Messages[i]
			if m.ID != id {
				continue
			}
			payload := &domain.MessagePayload{ID: m.ID, WithdrawalKey: m.WithdrawalKey, EditProvenance: m.EditProvenance, DeleteProvenance: m.DeleteProvenance}
			var ok bool
			target, ok = pinOriginal(peer, id, payload)
			if !ok {
				return target, "", fmt.Errorf("message has no verified pin identity")
			}
			break
		}
	} else {
		for _, m := range s.Messages[peer] {
			if m == nil || m.ID != id {
				continue
			}
			var ok bool
			target, ok = pinOriginal(peer, id, m)
			if !ok {
				return target, "", fmt.Errorf("message has no verified pin identity")
			}
			break
		}
	}
	if target.Scope == "" {
		return target, "", fmt.Errorf("message not found")
	}
	if s.SharedPins != nil {
		if current, ok := s.SharedPins.Targets[target.Original]; ok {
			if current.Peer != peer || current.MessageID != id || current.Scope != target.Scope || current.Conversation != target.Conversation {
				return domain.PinTargetState{}, "", fmt.Errorf("pin history does not match this message")
			}
			target = current
		}
	}
	return target, target.Original, nil
}
