package messaging

import (
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
)

// One owned scheduler, four sends total, one per exact recipient key. Snapshots
// are immutable while in flight; acknowledgements CAS against latest intent.
func (t *Service) RunSharedEdits(parent context.Context) func() {
	return runAuthorJobs(parent, func() []domain.EditRequest {
		if t.Security == nil {
			return nil
		}
		repo, ok := t.Store.(domain.SharedEditRepository)
		if !ok {
			return nil
		}
		return repo.PendingSharedEdits()
	}, func(r domain.EditRequest) string { return r.Original + ":" + r.Recipient }, func(r domain.EditRequest) string { return r.Recipient }, func(req domain.EditRequest) {
		if repo, ok := t.Store.(domain.SharedEditRepository); ok {
			t.deliverSharedEdit(repo, req)
		}
	})
}
func (t *Service) deliverSharedEdit(repo domain.SharedEditRepository, req domain.EditRequest) {
	result := "not-confirmed"
	t.AcceptMu.Lock()
	scopeError := repo.CheckSharedEdit(req)
	t.AcceptMu.Unlock()
	current, err := t.Security.ClearContext(req.Recipient)
	if scopeError != nil {
		result = "scope-changed"
	} else if err != nil || current.Pairing != req.Pairing {
		result = "approval-changed"
	} else {
		reply, e := t.Security.ExchangeEdit(req)
		if e == nil {
			result = reply.Result
		}
	}
	t.AcceptMu.Lock()
	changed := false
	current, err = t.Security.ClearContext(req.Recipient)
	if err != nil || current.Pairing != req.Pairing {
		result = "approval-changed"
	}
	if err == nil && result != "approval-changed" {
		err = t.Security.AuthorizeEdits(map[string]domain.ClearContext{current.Remote: current}, func() error { var e error; changed, e = repo.MarkSharedEditResult(req, result); return e })
	} else {
		changed, err = repo.MarkSharedEditResult(req, result)
	}
	t.AcceptMu.Unlock()
	if err == nil && changed {
		t.sharedChanged("")
	}
}
