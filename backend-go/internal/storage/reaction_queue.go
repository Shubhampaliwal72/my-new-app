package storage

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func reactionTargetFromSnapshot(d *historySnapshot, peer, id string) (domain.ReactionTargetState, bool) {
	if strings.HasPrefix(peer, "group:") {
		groupID := strings.TrimPrefix(peer, "group:")
		for _, record := range d.Groups {
			if record.Group.ID != groupID || record.Hidden || domain.GroupState(record) != "active" {
				continue
			}
			for i := range record.Messages {
				m := record.Messages[i]
				payload := &domain.MessagePayload{ID: m.ID, WithdrawalKey: m.WithdrawalKey, EditProvenance: m.EditProvenance, DeleteProvenance: m.DeleteProvenance}
				if m.ID == id {
					return reactionOriginal(peer, id, payload)
				}
			}
		}
		return domain.ReactionTargetState{}, false
	}
	for _, m := range d.Messages[peer] {
		if m != nil && m.ID == id {
			return reactionOriginal(peer, id, m)
		}
	}
	return domain.ReactionTargetState{}, false
}

func (s *Store) QueueSharedReaction(actor string, target domain.ReactionTargetState, save domain.ReactionSave, contexts map[string]domain.ClearContext, groupRevision uint64) error {
	if !domain.ClearDevice(actor) || !domain.ValidReactionEmoji(save.Emoji) || save.MessageID != target.MessageID || save.PeerID != target.Peer || target.Original == "" || len(contexts) == 0 || len(contexts) > domain.MaxGroupMembers {
		return fmt.Errorf("invalid reaction scope")
	}
	if s.PersistenceWriter == nil {
		return fmt.Errorf("reaction history unavailable")
	}
	if target.Scope == "direct" && groupRevision != 0 || target.Scope == "group" && (groupRevision == 0 || target.Group == nil) {
		return fmt.Errorf("reaction membership changed")
	}
	for id, ctx := range contexts {
		if id != ctx.Remote || ctx.Owner != actor || ctx.Pairing == "" {
			return fmt.Errorf("reaction pairing changed")
		}
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		actual, ok := reactionTargetFromSnapshot(d, save.PeerID, save.MessageID)
		if !ok || actual.Original != target.Original || actual.Scope != target.Scope {
			return false, fmt.Errorf("message reaction scope changed")
		}
		if actual.Scope == "direct" {
			if actor != actual.Author && actor != actual.Recipient {
				return false, fmt.Errorf("actor is outside this conversation")
			}
			remote := actual.Author
			if remote == actor {
				remote = actual.Recipient
			}
			if len(contexts) != 1 || contexts[remote].Remote != remote {
				return false, fmt.Errorf("direct reaction recipient changed")
			}
		} else {
			record, found := groupRecord(d, actual.Conversation)
			if !found || record.Group.Revision != groupRevision || !sameEditMember(*actual.Group, record.Group, actor) {
				return false, fmt.Errorf("group membership changed")
			}
			actual.Group = domain.CopyGroupPointer(target.Group)
		}
		state := ensureReactionState(d)
		current, found := state.Targets[target.Original]
		if found {
			if current.MessageID != target.MessageID || current.Peer != target.Peer || current.Scope != target.Scope {
				return false, fmt.Errorf("reaction target identity conflict")
			}
			actual = current
		}
		valueKey := domain.ReactionValueKey(actor, save.Emoji)
		currentValue := actual.Values[valueKey]
		if currentValue.Active == save.Active {
			return false, nil
		}
		counter, _ := strconv.ParseUint(currentValue.Counter, 10, 64)
		if counter == ^uint64(0) {
			return false, fmt.Errorf("reaction counter exhausted")
		}
		counter++
		operation, err := domain.ClearID()
		if err != nil {
			return false, err
		}
		actorState := domain.ReactionActorState{Counter: strconv.FormatUint(counter, 10), Operation: operation, Active: save.Active}
		setReactionValue(&actual, actor, save.Emoji, actorState)
		state.Targets[target.Original] = actual
		queued := 0
		for recipient, ctx := range contexts {
			revision := uint64(0)
			if actual.Scope == "group" {
				record, _ := groupRecord(d, actual.Conversation)
				if !sameEditMember(*actual.Group, record.Group, recipient) {
					continue
				}
				revision = groupRevision
			}
			req := domain.ReactionRequest{Kind: "message-reaction", Version: 1, Operation: operation, Original: target.Original, MessageID: target.MessageID, Scope: target.Scope, Conversation: actual.Conversation, Actor: actor, Recipient: recipient, Pairing: ctx.Pairing, GroupRevision: strconv.FormatUint(revision, 10), Counter: actorState.Counter, Emoji: save.Emoji, Active: save.Active}
			if req.Validate() != nil {
				return false, fmt.Errorf("could not create reaction event")
			}
			// An absolute newer state supersedes any older local intent for this
			// actor/emoji/recipient. Receiver counters make a delayed older send safe.
			for oldKey, old := range state.Outbox {
				previous := old.Request
				if previous.Original == req.Original && previous.Actor == req.Actor && previous.Emoji == req.Emoji && previous.Recipient == req.Recipient {
					delete(state.Outbox, oldKey)
				}
			}
			if len(state.Outbox) >= domain.ReactionRecordLimit {
				return false, fmt.Errorf("reaction sync queue is full")
			}
			state.Outbox[reactionOutboxKey(req)] = domain.ReactionOutbox{Request: req, State: "pending"}
			queued++
		}
		if queued == 0 {
			return false, fmt.Errorf("no eligible paired reaction recipients")
		}
		return true, nil
	}, s.applyReactionCandidate)
}

func groupRecord(d *historySnapshot, id string) (domain.GroupRecord, bool) {
	for _, record := range d.Groups {
		if record.Group.ID == id {
			return record, true
		}
	}
	return domain.GroupRecord{}, false
}
