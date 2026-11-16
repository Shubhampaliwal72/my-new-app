package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
	"strings"
)

// Lock order: LocalActionsMu -> FlushMu -> historyMu -> header locks -> Mu.
// Mu stays owned through replacement: direct arrivals/status updates cannot
// observe a tentative deletion or be overwritten by rollback. The candidate
// never aliases live maps; a failed write leaves live history untouched.
func (s *Store) clearTransaction(change func(*historySnapshot) (bool, error)) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("durable clear storage unavailable")
	}
	s.LocalActionsMu.Lock()
	defer s.LocalActionsMu.Unlock()
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.historyMu.Lock()
	defer s.historyMu.Unlock()
	if s.historyError != nil {
		return fmt.Errorf("history recovery required before clearing")
	}
	d := s.snapshotHeader()
	s.Mu.Lock()
	defer s.Mu.Unlock()
	s.snapshotBody(d)
	if err := ensureSnapshotInstances(d); err != nil {
		return err
	}
	changed, err := change(d)
	if err != nil || !changed {
		return err
	}
	if err = validateClearState(d); err != nil {
		return err
	}
	if err = s.writeSnapshotTo(d, s.PersistenceWriter.DataFile); err != nil {
		return fmt.Errorf("could not commit clear state; no completion acknowledged: %w", err)
	}
	s.Messages, s.LocalEdits, s.Clear = d.Messages, d.LocalEdits, d.Clear
	return nil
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
