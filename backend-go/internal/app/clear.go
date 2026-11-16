package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

type ClearCommand struct {
	Action   string `json:"action"`
	Peer     string `json:"peerId"`
	Scope    string `json:"scope"`
	ID       string `json:"requestId"`
	Expected string `json:"expectedRevision"`
}

func (s *Service) clearParts(peer, scope string) (domain.ClearRepository, domain.ClearSecurity, domain.ClearContext, error) {
	var ctx domain.ClearContext
	repo, ok := s.Store.(domain.ClearRepository)
	if !ok {
		return nil, nil, ctx, fmt.Errorf("durable clear storage unavailable")
	}
	sec, ok := s.Security.(domain.ClearSecurity)
	if !ok {
		return nil, nil, ctx, fmt.Errorf("authenticated clear control unavailable")
	}
	if peer == "" || len(peer) > 256 || scope != "me" && scope != "everyone" {
		return nil, nil, ctx, fmt.Errorf("select a valid conversation and scope")
	}
	if p, ok := s.Store.View().PeerRegistry.Lookup(peer); ok {
		peer = p.ID
	}
	if scope == "me" {
		return repo, sec, sec.LocalClearContext(peer), nil
	}
	ctx, err := sec.ClearContext(peer)
	return repo, sec, ctx, err
}

func authorizeClear(sec domain.ClearSecurity, ctx domain.ClearContext, scope string, action func() error) error {
	if scope == "me" {
		return action()
	}
	return sec.AuthorizeClear(ctx, action)
}

func (s *Service) ClearStatus(peer, scope string) (domain.ClearView, error) {
	repo, _, ctx, err := s.clearParts(peer, scope)
	if err != nil {
		return domain.ClearView{}, err
	}
	return repo.ClearCurrent(ctx, scope)
}

func (s *Service) ClearAction(command ClearCommand) (domain.ClearView, error) {
	s.clearRequestMu.Lock()
	defer s.clearRequestMu.Unlock()
	if s.clearClosed {
		return domain.ClearView{}, fmt.Errorf("clear control is stopping")
	}
	repo, sec, ctx, err := s.clearParts(command.Peer, command.Scope)
	if err != nil {
		return domain.ClearView{}, err
	}
	scope, id := command.Scope, command.ID
	if !domain.ClearHex(id, 16) {
		return domain.ClearView{}, fmt.Errorf("invalid clear operation ID")
	}
	if command.Action == "prepare" {
		var op domain.ClearOperation
		err = authorizeClear(sec, ctx, scope, func() error { var e error; op, e = repo.PrepareClear(ctx, scope, id, command.Expected); return e })
		if err != nil {
			return domain.ClearView{}, err
		}
		if scope == "me" || op.LocalCleared || op.RemoteToken != "" {
			return domain.ClearOperationView(op), nil
		}
		reply, exchangeErr := sec.ExchangeClear(ctx, op.Request)
		return repo.UpdateClear(ctx, scope, id, func(current *domain.ClearOperation) error {
			if exchangeErr != nil {
				current.State = "not-confirmed"
				return nil
			}
			current.RemoteToken, current.RemoteDigest, current.RemoteCount = reply.Token, reply.Digest, reply.Count
			current.State = "prepared"
			return nil
		})
	}
	if command.Action != "commit" {
		return domain.ClearView{}, fmt.Errorf("unsupported clear action")
	}
	var view domain.ClearView
	err = authorizeClear(sec, ctx, scope, func() error { var e error; view, e = repo.CommitLocalClear(ctx, scope, id); return e })
	if err != nil || scope == "me" || view.PeerConfirmed {
		return view, err
	}
	// Repeated HTTP commits reuse the same durable request; in-flight coalescing
	// avoids another worker without changing or expanding its stored scope.
	s.clearMu.Lock()
	if s.clearFlights == nil {
		s.clearFlights = map[string]bool{}
	}
	if !s.clearFlights[id] {
		s.clearFlights[id] = true
		s.clearWorkers.Add(1)
		go s.deliverScopedClear(repo, sec, ctx, scope, id)
	}
	s.clearMu.Unlock()
	return view, nil
}
