package storage

import (
	"fmt"
	"sort"
	"strconv"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) CheckSharedPin(req domain.PinRequest) error {
	if req.Validate() != nil {
		return fmt.Errorf("invalid pin request")
	}
	s.Mu.RLock()
	target, ok := domain.PinTargetState{}, false
	if s.SharedPins != nil {
		target, ok = s.SharedPins.Targets[req.Original]
	}
	s.Mu.RUnlock()
	if !ok || target.MessageID != req.MessageID || target.Scope != req.Scope || target.Conversation != req.Conversation {
		return fmt.Errorf("pin identity changed")
	}
	if req.Scope == "group" {
		revision, _ := strconv.ParseUint(req.GroupRevision, 10, 64)
		s.Mu.RLock()
		record, found := s.Groups[req.Conversation]
		s.Mu.RUnlock()
		if !found || record.Hidden || domain.GroupState(record) != "active" || record.Group.Revision != revision || record.Group.OwnerDeviceID != req.Actor || !groupHasDevice(record.Group, req.Recipient) || domain.VerifyGroupEvidence(record.Group) != nil {
			return fmt.Errorf("pin membership changed")
		}
	}
	_, orig, err := s.PinEvidence(target.Peer, req.MessageID)
	if err != nil || orig != req.Original {
		return fmt.Errorf("pin target unavailable")
	}
	return nil
}
func (s *Store) PendingSharedPins() []domain.PinRequest {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var list []domain.PinRequest
	if s.SharedPins == nil {
		return list
	}
	for _, row := range s.SharedPins.Outbox {
		if row.State == "pending" {
			list = append(list, row.Request)
		}
	}
	sort.Slice(list, func(i, j int) bool {
		a, _ := strconv.ParseUint(list[i].Counter, 10, 64)
		b, _ := strconv.ParseUint(list[j].Counter, 10, 64)
		if a == b {
			return list[i].Operation < list[j].Operation
		}
		return a < b
	})
	return list
}
func (s *Store) PinPeerForOriginal(original string) (string, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	if s.SharedPins == nil {
		return "", false
	}
	target, ok := s.SharedPins.Targets[original]
	return target.Peer, ok
}
func (s *Store) MarkSharedPin(req domain.PinRequest, result string) (bool, error) {
	if result == "" || len(result) > 64 {
		return false, fmt.Errorf("invalid pin result")
	}
	state := "paused"
	if result == "applied" || result == "already-applied" || result == "superseded" {
		state = "confirmed"
	} else if result == "not-confirmed" {
		state = "pending"
	}
	changed := false
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		ledger := ensurePinState(d)
		key := pinOutboxKey(req)
		row, ok := ledger.Outbox[key]
		if !ok || row.Request != req || row.State != "pending" {
			return false, nil
		}
		row.State, row.Result = state, result
		ledger.Outbox[key] = row
		changed = true
		return true, nil
	}, s.applyPinCandidate)
	return changed, err
}

func pinTargetFromSnapshot(d *historySnapshot, peer, id string) (domain.PinTargetState, bool) {
	if strings.HasPrefix(peer, "group:") {
		gid := strings.TrimPrefix(peer, "group:")
		record, ok := groupRecord(d, gid)
		if !ok || record.Hidden || domain.GroupState(record) != "active" {
			return domain.PinTargetState{}, false
		}
		for _, m := range record.Messages {
			if m.ID == id {
				p := &domain.MessagePayload{ID: m.ID, WithdrawalKey: m.WithdrawalKey, EditProvenance: m.EditProvenance, DeleteProvenance: m.DeleteProvenance}
				return pinOriginal(peer, id, p)
			}
		}
		return domain.PinTargetState{}, false
	}
	for _, m := range d.Messages[peer] {
		if m != nil && m.ID == id {
			return pinOriginal(peer, id, m)
		}
	}
	return domain.PinTargetState{}, false
}

func (s *Store) QueueSharedPin(actor string, target domain.PinTargetState, save domain.PinSave, contexts map[string]domain.ClearContext, revision uint64) error {
	if !domain.ClearDevice(actor) || save.MessageID != target.MessageID || save.PeerID != target.Peer || target.Original == "" || len(contexts) == 0 || len(contexts) > domain.MaxGroupMembers || s.PersistenceWriter == nil {
		return fmt.Errorf("invalid pin operation")
	}
	if target.Scope == "direct" && revision != 0 || target.Scope == "group" && (revision == 0 || target.Group == nil) {
		return fmt.Errorf("pin membership changed")
	}
	for id, ctx := range contexts {
		if id != ctx.Remote || ctx.Owner != actor || ctx.Pairing == "" {
			return fmt.Errorf("pin pairing changed")
		}
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		actual, ok := pinTargetFromSnapshot(d, save.PeerID, save.MessageID)
		if !ok || actual.Original != target.Original {
			return false, fmt.Errorf("pin scope changed")
		}
		if actual.Scope == "direct" {
			if actor != actual.Author && actor != actual.Recipient {
				return false, fmt.Errorf("outside conversation")
			}
			remote := actual.Author
			if remote == actor {
				remote = actual.Recipient
			}
			if len(contexts) != 1 || contexts[remote].Remote != remote {
				return false, fmt.Errorf("direct recipient changed")
			}
		} else {
			record, found := groupRecord(d, actual.Conversation)
			if !found || record.Hidden || domain.GroupState(record) != "active" || record.Group.Revision != revision || record.Group.OwnerDeviceID != actor || domain.VerifyGroupEvidence(record.Group) != nil || actual.Group == nil || domain.VerifyGroupEvidence(*actual.Group) != nil {
				return false, fmt.Errorf("only the signed group owner can manage shared pins")
			}
			actual.Group = domain.CopyGroupPointer(target.Group)
		}
		ledger := ensurePinState(d)
		existing, found := ledger.Targets[target.Original]
		if found {
			if existing.Peer != target.Peer || existing.MessageID != target.MessageID || existing.Conversation != target.Conversation {
				return false, fmt.Errorf("pin target conflict")
			}
			actual = existing
		}
		if actual.Actors == nil {
			actual.Actors = map[string]domain.PinActorState{}
		}
		previous := actual.Actors[domain.PinActorKey(actor)]
		if previous.Active == save.Active {
			return false, nil
		}
		counter, _ := strconv.ParseUint(previous.Counter, 10, 64)
		if counter == ^uint64(0) {
			return false, fmt.Errorf("pin counter exhausted")
		}
		counter++
		op, err := domain.ClearID()
		if err != nil {
			return false, err
		}
		value := domain.PinActorState{Counter: strconv.FormatUint(counter, 10), Operation: op, Active: save.Active}
		actual.Actors[domain.PinActorKey(actor)] = value
		ledger.Targets[target.Original] = actual
		queued := 0
		for recipient, ctx := range contexts {
			rev := uint64(0)
			if actual.Scope == "group" {
				record, _ := groupRecord(d, actual.Conversation)
				if !sameEditMember(*actual.Group, record.Group, recipient) {
					continue
				}
				rev = revision
			}
			req := domain.PinRequest{Kind: "shared-pin", Version: 1, Operation: op, Original: target.Original, MessageID: target.MessageID, Scope: target.Scope, Conversation: target.Conversation, Actor: actor, Recipient: recipient, Pairing: ctx.Pairing, GroupRevision: strconv.FormatUint(rev, 10), Counter: value.Counter, Active: save.Active}
			if req.Validate() != nil {
				return false, fmt.Errorf("could not create pin event")
			}
			for key, row := range ledger.Outbox {
				p := row.Request
				if p.Original == req.Original && p.Actor == req.Actor && p.Recipient == req.Recipient {
					delete(ledger.Outbox, key)
				}
			}
			if len(ledger.Outbox) >= domain.PinRecordLimit {
				return false, fmt.Errorf("pin sync queue is full")
			}
			ledger.Outbox[pinOutboxKey(req)] = domain.PinOutbox{Request: req, State: "pending"}
			queued++
		}
		if queued == 0 {
			return false, fmt.Errorf("no eligible paired pin recipients")
		}
		return true, nil
	}, s.applyPinCandidate)
}

func (s *Store) ReceiveSharedPin(ctx domain.ClearContext, req domain.PinRequest) (string, error) {
	if req.Validate() != nil || req.Actor != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return "rejected", fmt.Errorf("pin identity changed")
	}
	result := "rejected"
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		actual, ok := pinTargetFromSnapshot(d, ctx.Peer, req.MessageID)
		if !ok || actual.Original != req.Original || actual.Scope != req.Scope || actual.Conversation != req.Conversation {
			result = "unavailable"
			return false, nil
		}
		if actual.Scope == "direct" {
			if ctx.Peer != actual.Peer || (req.Actor != actual.Author && req.Actor != actual.Recipient) || req.Actor == ctx.Owner {
				result = "scope-changed"
				return false, nil
			}
		} else {
			record, found := groupRecord(d, actual.Conversation)
			revision, _ := strconv.ParseUint(req.GroupRevision, 10, 64)
			if !found || record.Hidden || domain.GroupState(record) != "active" || revision != record.Group.Revision || actual.Group == nil || domain.VerifyGroupEvidence(*actual.Group) != nil || domain.VerifyGroupEvidence(record.Group) != nil || record.Group.OwnerDeviceID != req.Actor || !sameEditMember(*actual.Group, record.Group, ctx.Owner) {
				result = "scope-changed"
				return false, nil
			}
		}
		ledger := ensurePinState(d)
		target, exists := ledger.Targets[req.Original]
		if exists && (target.MessageID != req.MessageID || target.Scope != req.Scope || target.Conversation != req.Conversation) {
			result = "conflict"
			return false, nil
		}
		if !exists {
			target = actual
		}
		if target.Actors == nil {
			target.Actors = map[string]domain.PinActorState{}
		}
		key := domain.PinActorKey(req.Actor)
		previous := target.Actors[key]
		old, _ := strconv.ParseUint(previous.Counter, 10, 64)
		incoming, _ := strconv.ParseUint(req.Counter, 10, 64)
		if incoming < old {
			result = "superseded"
			return false, nil
		}
		if incoming == old {
			if previous.Operation == req.Operation && previous.Active == req.Active {
				result = "already-applied"
			} else {
				result = "conflict"
			}
			return false, nil
		}
		target.Actors[key] = domain.PinActorState{Counter: req.Counter, Operation: req.Operation, Active: req.Active}
		ledger.Targets[req.Original] = target
		result = "applied"
		return true, nil
	}, s.applyPinCandidate)
	if err != nil {
		return "rejected", err
	}
	return result, nil
}
