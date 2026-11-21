package storage

import "fmt"

// Lock order: LocalActionsMu -> FlushMu -> historyMu -> header locks -> Mu.
// A candidate never aliases live maps. Readers, arrivals and delivery updates
// cannot observe tentative state or be discarded by a failed-write rollback.
// apply runs only after replacement, while Mu is still held.
func (s *Store) historyTransaction(change func(*historySnapshot) (bool, error), apply func(*historySnapshot)) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("history persistence unavailable")
	}
	s.LocalActionsMu.Lock()
	defer s.LocalActionsMu.Unlock()
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.historyMu.Lock()
	defer s.historyMu.Unlock()
	if s.historyError != nil {
		return fmt.Errorf("history recovery required before changing saved state")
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
	invalidateMissingShared(d)
	if err = validateSharedState(d); err != nil {
		return err
	}
	if err = validateDeleteState(d); err != nil {
		return err
	}
	if err = validateReactionState(d); err != nil {
		return err
	}
	if err = validatePinState(d); err != nil {
		return err
	}
	if err = d.Transfers.Validate(); err != nil {
		return err
	}
	if err = s.writeSnapshotTo(d, s.PersistenceWriter.DataFile); err != nil {
		return fmt.Errorf("could not commit history state; no completion acknowledged: %w", err)
	}
	apply(d)
	s.SharedEdits = d.SharedEdits
	s.SharedDeletes = d.SharedDeletes
	s.SharedReactions = d.SharedReactions
	s.SharedPins = d.SharedPins
	s.Transfers = d.Transfers
	return nil
}
