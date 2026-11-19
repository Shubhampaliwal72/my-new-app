package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
	"strings"
)

func (s *Store) clearTransaction(change func(*historySnapshot) (bool, error)) error {
	return s.historyTransaction(change, func(d *historySnapshot) {
		s.Messages, s.LocalEdits, s.Clear = d.Messages, d.LocalEdits, d.Clear
	})
}

func (s *Store) SetClearOwner(owner string) error {
	if !domain.ClearDevice(owner) {
		return fmt.Errorf("invalid history owner")
	}
	err := s.clearTransaction(func(d *historySnapshot) (bool, error) {
		if d.Clear.Owner != "" && d.Clear.Owner != owner {
			return false, fmt.Errorf("history clear identity mismatch; preserve the original profile")
		}
		d.Clear.Owner = owner
		return true, nil
	})
	if err != nil {
		s.historyMu.Lock()
		s.historyError = err
		s.historyMu.Unlock()
	}
	return err
}

func removeClearScope(d *historySnapshot, op domain.ClearOperation) {
	selected := map[string]bool{}
	for _, instance := range op.Instances {
		selected[instance] = true
	}
	var through uint64
	for _, row := range op.Instances {
		n, _ := strconv.ParseUint(strings.TrimPrefix(row, d.Clear.Epoch+"-"), 10, 64)
		if n > through {
			through = n
		}
	}
	for _, key := range op.Keys {
		if through > d.Clear.Cleared[key] {
			d.Clear.Cleared[key] = through
		}
		var keep []*domain.MessagePayload
		for _, m := range d.Messages[key] {
			if selected[d.Clear.Instances[key][m.ID]] {
				pruneReactionsForMessage(d, key, m.ID)
				invalidateSharedOriginal(d.SharedEdits, m.EditProvenance)
				delete(d.LocalEdits[key], m.ID)
				delete(d.Clear.Instances[key], m.ID)
			} else {
				keep = append(keep, m)
			}
		}
		d.Messages[key] = keep
	}
}

func (s *Store) publishScopedClear(peer string) {
	s.Mu.RLock()
	epoch, through := s.Clear.Epoch, strconv.FormatUint(s.Clear.Cleared[peer], 10)
	s.Mu.RUnlock()
	if s.WSHub != nil {
		s.WSHub.BroadcastTopic("/topic/messages/cleared", map[string]interface{}{"peerId": peer, "scoped": true, "epoch": epoch, "through": through})
	}
}
