package storage

import (
	"fmt"
	"strconv"

	"github.com/yourname/messenger-backend/internal/domain"
)

func emptyPinState() *domain.SharedPinState { return domain.CopySharedPins(nil) }
func groupHasDevice(group domain.Group, id string) bool {
	for _, member := range group.Members {
		if member.DeviceID == id {
			return true
		}
	}
	return false
}
func ensurePinState(d *historySnapshot) *domain.SharedPinState {
	if d.SharedPins == nil {
		d.SharedPins = emptyPinState()
	}
	if d.SharedPins.Targets == nil {
		d.SharedPins.Targets = map[string]domain.PinTargetState{}
	}
	if d.SharedPins.Outbox == nil {
		d.SharedPins.Outbox = map[string]domain.PinOutbox{}
	}
	return d.SharedPins
}
func pinOutboxKey(r domain.PinRequest) string         { return r.Operation + ":" + r.Recipient }
func (s *Store) applyPinCandidate(d *historySnapshot) { s.SharedPins = d.SharedPins }

func validatePinState(d *historySnapshot) error {
	if d.SharedPins == nil {
		return fmt.Errorf("missing shared pin history; preserve profile for recovery")
	}
	state := d.SharedPins
	if state.Version != 1 || state.Targets == nil || state.Outbox == nil || len(state.Targets) > domain.PinRecordLimit || len(state.Outbox) > domain.PinRecordLimit {
		return fmt.Errorf("invalid shared pin history")
	}
	for key, target := range state.Targets {
		if key != target.Original || !domain.ClearHex(key, 32) || target.MessageID == "" || len(target.MessageID) > 200 || target.Peer == "" || len(target.Peer) > 256 || target.Actors == nil {
			return fmt.Errorf("invalid shared pin target")
		}
		if target.Scope == "direct" {
			if !domain.ClearDevice(target.Author) || !domain.ClearDevice(target.Recipient) || target.Author == target.Recipient || target.Conversation != domain.DirectPinConversation(target.Author, target.Recipient) || target.Group != nil {
				return fmt.Errorf("invalid direct pin target")
			}
		} else if target.Scope == "group" {
			if target.Group == nil || target.Conversation != target.Group.ID || domain.VerifyGroupEvidence(*target.Group) != nil || !domain.ClearDevice(target.Author) || !domain.GroupHasMember(*target.Group, target.Author) {
				return fmt.Errorf("invalid group pin target")
			}
		} else {
			return fmt.Errorf("invalid pin scope")
		}
		if len(target.Actors) > domain.MaxGroupMembers {
			return fmt.Errorf("pin actor capacity exceeded")
		}
		for actor, value := range target.Actors {
			n, err := strconv.ParseUint(value.Counter, 10, 64)
			if !domain.ClearDevice(actor) || actor != domain.PinActorKey(actor) || err != nil || n == 0 || strconv.FormatUint(n, 10) != value.Counter || !domain.ClearHex(value.Operation, 16) {
				return fmt.Errorf("invalid pin actor state")
			}
		}
	}
	for key, outbox := range state.Outbox {
		r := outbox.Request
		target, ok := state.Targets[r.Original]
		if r.Validate() != nil || key != pinOutboxKey(r) || !ok || target.MessageID != r.MessageID || target.Scope != r.Scope || target.Conversation != r.Conversation {
			return fmt.Errorf("invalid pin outbox")
		}
		validResult := outbox.Result == "" || outbox.Result == "applied" || outbox.Result == "already-applied" || outbox.Result == "superseded" || outbox.Result == "conflict" || outbox.Result == "unavailable" || outbox.Result == "scope-changed" || outbox.Result == "rejected" || outbox.Result == "not-confirmed" || outbox.Result == "approval-changed"
		validState := outbox.State == "pending" && (outbox.Result == "" || outbox.Result == "not-confirmed") || outbox.State == "confirmed" && (outbox.Result == "applied" || outbox.Result == "already-applied" || outbox.Result == "superseded") || outbox.State == "paused" && (outbox.Result == "conflict" || outbox.Result == "unavailable" || outbox.Result == "scope-changed" || outbox.Result == "rejected" || outbox.Result == "approval-changed")
		if !validResult || !validState {
			return fmt.Errorf("invalid pin delivery outcome")
		}
	}
	return nil
}
