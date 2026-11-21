package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
)

type historySnapshot struct {
	Transfers       *domain.TransferState                         `json:"transfers"`
	SharedDeletes   *domain.SharedDeleteState                     `json:"sharedDeletes"`
	SharedReactions *domain.SharedReactionState                   `json:"sharedReactions"`
	SharedPins      *domain.SharedPinState                        `json:"sharedPins"`
	SharedEdits     *domain.SharedEditState                       `json:"sharedEdits"`
	SchemaVersion   int                                           `json:"schemaVersion"`
	Clear           *domain.ClearState                            `json:"clearState"`
	LocalEdits      map[string]map[string]domain.LocalMessageEdit `json:"localEdits,omitempty"`
	DeletedMessages map[string]map[string]int64                   `json:"deletedMessages,omitempty"`
	Scheduled       []domain.ScheduledMessage                     `json:"scheduled,omitempty"`
	Profile         domain.Profile                                `json:"profile"`
	Peers           map[string]*domain.Peer                       `json:"peers"`
	Messages        map[string][]*domain.MessagePayload           `json:"messages"`
	Groups          []domain.GroupRecord                          `json:"groups,omitempty"`
}

func (s *Store) snapshotHeader() *historySnapshot {
	s.ProfileMu.RLock()
	p := s.Profile
	s.ProfileMu.RUnlock()
	return &historySnapshot{SchemaVersion: historySchemaVersion, Profile: p, Peers: s.PeerRegistry.Snapshot(), Scheduled: s.ListScheduled()}
}

// Caller owns Store.Mu. No live maps or message pointers escape into a candidate.
func (s *Store) snapshotBody(d *historySnapshot) {
	d.Transfers = domain.CopyTransfers(s.Transfers)
	d.SharedDeletes = domain.CopySharedDeletes(s.SharedDeletes)
	d.SharedReactions = domain.CopySharedReactions(s.SharedReactions)
	d.SharedPins = domain.CopySharedPins(s.SharedPins)
	d.SharedEdits = domain.CopySharedEdits(s.SharedEdits)
	d.Clear = copyClearState(s.Clear)
	d.LocalEdits = make(map[string]map[string]domain.LocalMessageEdit, len(s.LocalEdits))
	for key, edits := range s.LocalEdits {
		d.LocalEdits[key] = make(map[string]domain.LocalMessageEdit, len(edits))
		for id, edit := range edits {
			d.LocalEdits[key][id] = edit
		}
	}
	d.DeletedMessages = make(map[string]map[string]int64, len(s.DeletedMessages))
	for key, ids := range s.DeletedMessages {
		d.DeletedMessages[key] = make(map[string]int64, len(ids))
		for id, at := range ids {
			d.DeletedMessages[key][id] = at
		}
	}
	d.Messages = make(map[string][]*domain.MessagePayload, len(s.Messages))
	for key, list := range s.Messages {
		for _, message := range list {
			d.Messages[key] = append(d.Messages[key], cloneMessage(message))
		}
	}
	for _, group := range s.Groups {
		d.Groups = append(d.Groups, domain.CopyGroupRecord(group))
	}
	sort.Slice(d.Groups, func(i, j int) bool { return d.Groups[i].Group.CreatedAt < d.Groups[j].Group.CreatedAt })
}

func copyClearState(state *domain.ClearState) *domain.ClearState {
	if state == nil {
		return nil
	}
	copy := *state
	copy.Cleared = map[string]uint64{}
	for key, n := range state.Cleared {
		copy.Cleared[key] = n
	}
	copy.Instances = make(map[string]map[string]string, len(state.Instances))
	for key, rows := range state.Instances {
		copy.Instances[key] = make(map[string]string, len(rows))
		for id, row := range rows {
			copy.Instances[key][id] = row
		}
	}
	copy.Operations = make(map[string]domain.ClearOperation, len(state.Operations))
	for key, op := range state.Operations {
		op.Keys = append([]string(nil), op.Keys...)
		op.Instances = append([]string(nil), op.Instances...)
		copy.Operations[key] = op
	}
	return &copy
}
