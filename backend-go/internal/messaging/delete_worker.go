package messaging

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (t *Service) RunSharedDeletes(parent context.Context) func() {
	return runAuthorJobs(parent, func() []domain.DeleteRequest {
		repo, err := t.deletionRepository()
		if err != nil {
			return nil
		}
		return repo.PendingSharedDeletes()
	}, func(r domain.DeleteRequest) string { return r.Original + ":" + r.Recipient }, func(r domain.DeleteRequest) string { return r.Recipient }, t.deliverSharedDelete)
}
func (t *Service) deliverSharedDelete(req domain.DeleteRequest) {
	repo, err := t.deletionRepository()
	if err != nil {
		return
	}
	result := "not-confirmed"
	t.AcceptMu.Lock()
	e, found := repo.SharedDeleteEvidence(req.Original)
	current, err := t.Security.ClearContext(req.Recipient)
	if !found || repo.CheckSharedDelete(req) != nil {
		err = fmt.Errorf("withdrawal scope unavailable")
	}
	if err == nil && current.Pairing == req.Pairing {
		err = t.authorizeDelete(e, map[string]domain.ClearContext{current.Remote: current}, func() error { return repo.CheckSharedDelete(req) })
	} else {
		result = "approval-changed"
	}
	t.AcceptMu.Unlock()
	if err != nil {
		result = "scope-changed"
	} else if result != "approval-changed" {
		if reply, e := t.Security.ExchangeDelete(req); e == nil {
			result = reply.Result
		} else {
			switch domain.DeliveryErrorCode(e) {
			case "SECURE_CONNECTION_FAILED", "PROTOCOL_UNCONFIRMED":
				result = "unsupported"
			}
		}
	}
	t.AcceptMu.Lock()
	changed := false
	e, found = repo.SharedDeleteEvidence(req.Original)
	current, err = t.Security.ClearContext(req.Recipient)
	if !found || err != nil || current.Pairing != req.Pairing {
		result = "approval-changed"
		changed, err = repo.MarkSharedDeleteResult(req, result)
	} else {
		err = t.authorizeDelete(e, map[string]domain.ClearContext{current.Remote: current}, func() error { var err error; changed, err = repo.MarkSharedDeleteResult(req, result); return err })
		if err != nil {
			changed, err = repo.MarkSharedDeleteResult(req, "scope-changed")
		}
	}
	t.AcceptMu.Unlock()
	if changed && err == nil {
		if e, ok := repo.SharedDeleteEvidence(req.Original); ok {
			t.sharedChanged(e.Peer)
		}
	}
}
