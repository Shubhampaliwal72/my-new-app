package app

import (
	"context"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) deliverScopedClear(repo domain.ClearRepository, sec domain.ClearSecurity, ctx domain.ClearContext, scope, id string) {
	defer s.clearWorkers.Done()
	defer func() { s.clearMu.Lock(); delete(s.clearFlights, id); s.clearMu.Unlock() }()
	parent := s.Context
	if parent == nil {
		parent = context.Background()
	}
	deadline, cancel := context.WithTimeout(parent, 30*time.Second)
	defer cancel()
	op, err := repo.ClearOperation(ctx, scope, id)
	if err != nil {
		return
	}
	_, err = repo.UpdateClear(ctx, scope, id, func(op *domain.ClearOperation) error { op.State = "pending"; return nil })
	if err != nil {
		return
	}
	r := op.Request
	r.Action, r.Token, r.Digest = "commit", op.RemoteToken, op.RemoteDigest
	confirmed := false
	for attempt := 0; attempt < 3; attempt++ {
		select {
		case <-deadline.Done():
			attempt = 3
			continue
		default:
		}
		if _, err = sec.ExchangeClear(ctx, r); err == nil {
			confirmed = true
			break
		}
		select {
		case <-deadline.Done():
			attempt = 3
		case <-time.After(time.Duration(attempt+1) * 250 * time.Millisecond):
		}
	}
	state := "not-confirmed"
	if confirmed {
		state = "confirmed"
	}
	_, _ = repo.UpdateClear(ctx, scope, id, func(op *domain.ClearOperation) error { op.State = state; return nil })
}

func (s *Service) StopClear() {
	s.clearRequestMu.Lock()
	s.clearClosed = true
	s.clearRequestMu.Unlock()
	s.clearWorkers.Wait()
}
