package messaging

import (
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

// One owned scheduler, four sends total, one per exact recipient key. Snapshots
// are immutable while in flight; acknowledgements CAS against latest intent.
func (t *Service) RunSharedEdits(parent context.Context) func() {
	ctx, cancel := context.WithCancel(parent)
	done := make(chan struct{})
	go func() {
		defer close(done)
		ticker := time.NewTicker(time.Second)
		defer ticker.Stop()
		var workers sync.WaitGroup
		defer workers.Wait()
		busy := map[string]bool{}
		finished := make(chan string, 4)
		for {
			select {
			case <-ctx.Done():
				return
			case id := <-finished:
				delete(busy, id)
			case <-ticker.C:
				if t.Security == nil {
					continue
				}
				repo, ok := t.Store.(domain.SharedEditRepository)
				if !ok {
					continue
				}
				for _, request := range repo.PendingSharedEdits() {
					if len(busy) >= 4 {
						break
					}
					if busy[request.Recipient] {
						continue
					}
					busy[request.Recipient] = true
					workers.Add(1)
					go func(req domain.EditRequest) {
						defer workers.Done()
						defer func() { finished <- req.Recipient }()
						if ctx.Err() != nil {
							return
						}
						t.deliverSharedEdit(repo, req)
					}(request)
				}
			}
		}
	}()
	return func() { cancel(); <-done }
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
