package storage

import "fmt"

func (s *Store) RemoveScheduled(id string) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("schedule storage unavailable")
	}
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.ScheduleMu.Lock()
	old, found := s.Scheduled[id]
	if !found {
		s.ScheduleMu.Unlock()
		return nil
	}
	if old.Status == "pending" {
		s.ScheduleMu.Unlock()
		return fmt.Errorf("cancel pending jobs before removing them")
	}
	delete(s.Scheduled, id)
	s.ScheduleMu.Unlock()
	if err := s.PersistenceWriter.flushAtomicLocked(); err != nil {
		s.ScheduleMu.Lock()
		s.Scheduled[id] = old
		s.ScheduleMu.Unlock()
		return fmt.Errorf("could not update the schedule list")
	}
	return nil
}
