package storage

import (
	"fmt"
	"strconv"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) ReceiveSharedReaction(ctx domain.ClearContext, req domain.ReactionRequest) (string, error) {
	if req.Validate() != nil || req.Actor != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return "rejected", fmt.Errorf("reaction identity changed")
	}
	result := "rejected"
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		actual, ok := reactionTargetFromSnapshot(d, ctx.Peer, req.MessageID)
		if !ok || actual.Original != req.Original || actual.Scope != req.Scope || actual.Conversation != req.Conversation {
			result = "unavailable"
			return false, nil
		}
		if actual.Scope == "direct" {
			if ctx.Peer != actual.Peer || (req.Actor != actual.Author && req.Actor != actual.Recipient) || (ctx.Owner != actual.Author && ctx.Owner != actual.Recipient) || req.Actor == ctx.Owner {
				result = "scope-changed"
				return false, nil
			}
		} else {
			record, found := groupRecord(d, actual.Conversation)
			revision, _ := strconv.ParseUint(req.GroupRevision, 10, 64)
			if !found || record.Hidden || domain.GroupState(record) != "active" || revision != record.Group.Revision || actual.Group == nil || domain.VerifyGroupEvidence(*actual.Group) != nil || !sameEditMember(*actual.Group, record.Group, req.Actor) || !sameEditMember(*actual.Group, record.Group, ctx.Owner) {
				result = "scope-changed"
				return false, nil
			}
		}
		state := ensureReactionState(d)
		target, exists := state.Targets[req.Original]
		if exists && (target.MessageID != req.MessageID || target.Scope != req.Scope || target.Conversation != req.Conversation) {
			result = "conflict"
			return false, nil
		}
		if !exists {
			target = actual
		}
		key := domain.ReactionValueKey(req.Actor, req.Emoji)
		previous := target.Values[key]
		prior, _ := strconv.ParseUint(previous.Counter, 10, 64)
		incoming, _ := strconv.ParseUint(req.Counter, 10, 64)
		if incoming < prior {
			result = "superseded"
			return false, nil
		}
		if incoming == prior {
			if previous.Operation == req.Operation && previous.Active == req.Active {
				result = "already-applied"
			} else {
				result = "conflict"
			}
			return false, nil
		}
		setReactionValue(&target, req.Actor, req.Emoji, domain.ReactionActorState{Counter: req.Counter, Operation: req.Operation, Active: req.Active})
		state.Targets[req.Original] = target
		result = "applied"
		return true, nil
	}, s.applyReactionCandidate)
	if err != nil {
		return "rejected", err
	}
	return result, nil
}
