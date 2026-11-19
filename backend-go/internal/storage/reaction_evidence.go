package storage

import (
	"fmt"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func reactionOriginal(peer, id string, m *domain.MessagePayload) (domain.ReactionTargetState, bool) {
	if m == nil || m.ID != id || m.WithdrawalKey != "" {
		return domain.ReactionTargetState{}, false
	}
	state := domain.ReactionTargetState{Peer: peer, MessageID: id, Values: map[string]domain.ReactionActorState{}}
	if m.EditProvenance != nil {
		o := m.EditProvenance
		state.Scope, state.Author, state.Recipient = o.Scope, o.Author, o.Recipient
		state.Original = domain.EditFingerprint(*o)
		if o.Scope == "direct" {
			state.Conversation = domain.DirectReactionConversation(o.Author, o.Recipient)
			return state, domain.ClearDevice(o.Author) && domain.ClearDevice(o.Recipient)
		}
		g := o.Group
		if g != nil {
			state.Conversation, state.Group = g.ID, domain.CopyGroupPointer(g)
			return state, domain.VerifyGroupEvidence(*g) == nil
		}
	}
	if m.DeleteProvenance != nil {
		proof := m.DeleteProvenance
		o := &proof.Original
		state.Scope, state.Author, state.Recipient = o.Scope, o.Author, o.Recipient
		state.Original = domain.DeleteFingerprint(*proof)
		if o.Scope == "direct" {
			state.Conversation = domain.DirectReactionConversation(o.Author, o.Recipient)
			return state, domain.ClearDevice(o.Author) && domain.ClearDevice(o.Recipient)
		}
		g := o.Group
		if g != nil {
			state.Conversation, state.Group = g.ID, domain.CopyGroupPointer(g)
			return state, domain.VerifyGroupEvidence(*g) == nil
		}
	}
	return domain.ReactionTargetState{}, false
}

func (s *Store) ReactionEvidence(peer, id string) (domain.ReactionTargetState, string, error) {
	if peer == "" || id == "" {
		return domain.ReactionTargetState{}, "", fmt.Errorf("message is not eligible for reactions")
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var target domain.ReactionTargetState
	if strings.HasPrefix(peer, "group:") {
		groupID := strings.TrimPrefix(peer, "group:")
		record, ok := s.Groups[groupID]
		if !ok || record.Hidden || domain.GroupState(record) != "active" {
			return target, "", fmt.Errorf("group is not active")
		}
		for i := range record.Messages {
			m := domain.CopyGroupMessage(record.Messages[i])
			payload := &domain.MessagePayload{ID: m.ID, WithdrawalKey: m.WithdrawalKey, EditProvenance: m.EditProvenance, DeleteProvenance: m.DeleteProvenance}
			if m.ID != id {
				continue
			}
			var ok bool
			target, ok = reactionOriginal(peer, id, payload)
			if !ok {
				return target, "", fmt.Errorf("this message has no verified reaction identity")
			}
			break
		}
	} else {
		for _, message := range s.Messages[peer] {
			if message.ID != id {
				continue
			}
			var ok bool
			target, ok = reactionOriginal(peer, id, message)
			if !ok {
				return target, "", fmt.Errorf("this message has no verified reaction identity")
			}
			break
		}
	}
	if target.Scope == "" {
		return target, "", fmt.Errorf("message not found")
	}
	if s.SharedReactions != nil {
		if current, ok := s.SharedReactions.Targets[target.Original]; ok {
			if current.Peer != peer || current.MessageID != id || current.Scope != target.Scope || current.Conversation != target.Conversation {
				return domain.ReactionTargetState{}, "", fmt.Errorf("reaction history does not match this message")
			}
			target = current
		}
	}
	return target, target.Original, nil
}
