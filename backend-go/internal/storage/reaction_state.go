package storage

import (
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func emptyReactionState() *domain.SharedReactionState { return domain.CopySharedReactions(nil) }

func validateReactionState(d *historySnapshot) error {
	if d.SharedReactions == nil {
		return fmt.Errorf("missing shared reaction history; preserve the profile for recovery")
	}
	s := d.SharedReactions
	if s.Version != 1 || s.Targets == nil || s.Outbox == nil || len(s.Targets) > domain.ReactionRecordLimit || len(s.Outbox) > domain.ReactionRecordLimit {
		return fmt.Errorf("invalid shared reaction history")
	}
	for key, target := range s.Targets {
		if key != target.Original || !domain.ClearHex(key, 32) || target.MessageID == "" || len(target.MessageID) > 200 || target.Peer == "" || len(target.Peer) > 256 || target.Values == nil {
			return fmt.Errorf("invalid shared reaction target")
		}
		if target.Scope == "direct" {
			if target.Recipient == "" || !domain.ClearDevice(target.Author) || !domain.ClearDevice(target.Recipient) || target.Author == target.Recipient || target.Conversation != domain.DirectReactionConversation(target.Author, target.Recipient) || target.Group != nil {
				return fmt.Errorf("invalid direct reaction target")
			}
		} else if target.Scope == "group" {
			if target.Group == nil || target.Conversation != target.Group.ID || domain.VerifyGroupEvidence(*target.Group) != nil || !domain.ClearDevice(target.Author) || !domain.GroupHasMember(*target.Group, target.Author) {
				return fmt.Errorf("invalid group reaction target")
			}
		} else {
			return fmt.Errorf("invalid reaction target scope")
		}
		if len(target.Values) > domain.MaxGroupMembers*8 {
			return fmt.Errorf("reaction actor state capacity exceeded")
		}
		for key, value := range target.Values {
			parts := strings.SplitN(key, ":", 2)
			counter, err := strconv.ParseUint(value.Counter, 10, 64)
			if len(parts) != 2 || !domain.ClearDevice(parts[0]) || !domain.ValidReactionEmoji(parts[1]) || err != nil || counter == 0 || strconv.FormatUint(counter, 10) != value.Counter || !domain.ClearHex(value.Operation, 16) {
				return fmt.Errorf("invalid reaction actor state")
			}
		}
		s.Targets[key] = target
	}
	for key, outbox := range s.Outbox {
		r := outbox.Request
		target, exists := s.Targets[r.Original]
		if r.Validate() != nil || key != reactionOutboxKey(r) || !exists || target.MessageID != r.MessageID || target.Scope != r.Scope || target.Conversation != r.Conversation || outbox.State != "pending" && outbox.State != "confirmed" && outbox.State != "paused" {
			return fmt.Errorf("invalid reaction outbox")
		}
		validResult := outbox.Result == "" || outbox.Result == "applied" || outbox.Result == "already-applied" || outbox.Result == "superseded" || outbox.Result == "conflict" || outbox.Result == "unavailable" || outbox.Result == "scope-changed" || outbox.Result == "rejected" || outbox.Result == "not-confirmed" || outbox.Result == "approval-changed"
		validState := outbox.State == "pending" && (outbox.Result == "" || outbox.Result == "not-confirmed") || outbox.State == "confirmed" && (outbox.Result == "applied" || outbox.Result == "already-applied" || outbox.Result == "superseded") || outbox.State == "paused" && (outbox.Result == "conflict" || outbox.Result == "unavailable" || outbox.Result == "scope-changed" || outbox.Result == "rejected" || outbox.Result == "approval-changed")
		if !validResult || !validState {
			return fmt.Errorf("invalid reaction delivery outcome")
		}
	}
	return nil
}

func reactionOutboxKey(r domain.ReactionRequest) string { return r.Operation + ":" + r.Recipient }

func (s *Store) applyReactionCandidate(d *historySnapshot) { s.SharedReactions = d.SharedReactions }

func ensureReactionState(d *historySnapshot) *domain.SharedReactionState {
	if d.SharedReactions == nil {
		d.SharedReactions = emptyReactionState()
	}
	if d.SharedReactions.Targets == nil {
		d.SharedReactions.Targets = map[string]domain.ReactionTargetState{}
	}
	if d.SharedReactions.Outbox == nil {
		d.SharedReactions.Outbox = map[string]domain.ReactionOutbox{}
	}
	return d.SharedReactions
}

func setReactionValue(target *domain.ReactionTargetState, actor, emoji string, value domain.ReactionActorState) {
	if target.Values == nil {
		target.Values = map[string]domain.ReactionActorState{}
	}
	target.Values[domain.ReactionValueKey(actor, emoji)] = value
}

func (s *Store) CheckSharedReaction(req domain.ReactionRequest) error {
	if req.Validate() != nil {
		return fmt.Errorf("invalid reaction request")
	}
	s.Mu.RLock()
	target, ok := domain.ReactionTargetState{}, false
	if s.SharedReactions != nil {
		target, ok = s.SharedReactions.Targets[req.Original]
	}
	s.Mu.RUnlock()
	if !ok || target.MessageID != req.MessageID || target.Scope != req.Scope || target.Conversation != req.Conversation {
		return fmt.Errorf("reaction identity changed")
	}
	_, original, err := s.ReactionEvidence(target.Peer, req.MessageID)
	if err != nil || original != req.Original {
		return fmt.Errorf("reaction target is unavailable")
	}
	return nil
}

func (s *Store) PendingSharedReactions() []domain.ReactionRequest {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var result []domain.ReactionRequest
	if s.SharedReactions == nil {
		return result
	}
	for _, outbox := range s.SharedReactions.Outbox {
		if outbox.State == "pending" {
			result = append(result, outbox.Request)
		}
	}
	sort.Slice(result, func(i, j int) bool {
		left, _ := strconv.ParseUint(result[i].Counter, 10, 64)
		right, _ := strconv.ParseUint(result[j].Counter, 10, 64)
		if left == right {
			return result[i].Operation < result[j].Operation
		}
		return left < right
	})
	return result
}

func (s *Store) ReactionPeerForOriginal(original string) (string, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	if s.SharedReactions == nil {
		return "", false
	}
	target, ok := s.SharedReactions.Targets[original]
	return target.Peer, ok
}

func (s *Store) MarkSharedReaction(req domain.ReactionRequest, result string) (bool, error) {
	confirmed := result == "applied" || result == "already-applied" || result == "superseded"
	state := "paused"
	if confirmed {
		state = "confirmed"
	} else if result == "not-confirmed" {
		state = "pending"
	}
	if result == "" || len(result) > 64 {
		return false, fmt.Errorf("invalid reaction delivery result")
	}
	changed := false
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		ledger := ensureReactionState(d)
		key := reactionOutboxKey(req)
		outbox, ok := ledger.Outbox[key]
		if !ok || outbox.Request != req || outbox.State != "pending" {
			return false, nil
		}
		outbox.State = state
		outbox.Result = result
		ledger.Outbox[key] = outbox
		changed = true
		return true, nil
	}, s.applyReactionCandidate)
	return changed, err
}
