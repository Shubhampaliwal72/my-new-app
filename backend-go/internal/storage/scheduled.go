package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
)

func (s *Store) ListScheduled() []domain.ScheduledMessage {
	s.ScheduleMu.RLock()
	defer s.ScheduleMu.RUnlock()
	jobs := make([]domain.ScheduledMessage, 0, len(s.Scheduled))
	for _, job := range s.Scheduled {
		jobs = append(jobs, job)
	}
	sort.Slice(jobs, func(i, j int) bool { return jobs[i].DueAt < jobs[j].DueAt })
	return jobs
}

// The caller serializes job transitions. Failure rolls back the memory change
// before the scheduler can observe it; successful responses have reached disk.
func (s *Store) PutScheduled(job domain.ScheduledMessage) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("schedule persistence unavailable")
	}
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.ScheduleMu.Lock()
	if s.Scheduled == nil {
		s.Scheduled = make(map[string]domain.ScheduledMessage)
	}
	old, exists := s.Scheduled[job.ID]
	if !exists && len(s.Scheduled) >= 500 {
		s.ScheduleMu.Unlock()
		return fmt.Errorf("the schedule list is full; remove completed jobs first")
	}
	s.Scheduled[job.ID] = job
	s.ScheduleMu.Unlock()
	err := s.PersistenceWriter.flushAtomicLocked()
	if err != nil {
		s.ScheduleMu.Lock()
		if exists {
			s.Scheduled[job.ID] = old
		} else {
			delete(s.Scheduled, job.ID)
		}
		s.ScheduleMu.Unlock()
		s.NotifySave()
		return fmt.Errorf("could not save the schedule; no job was accepted")
	}
	return nil
}
