package messaging

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (t *Service) PinMessage(req domain.PinSave) error {
	t.AcceptMu.Lock()
	err := t.pinMessage(req)
	t.AcceptMu.Unlock()
	if err == nil {
		t.sharedChanged(req.PeerID)
	}
	return err
}
func (t *Service) pinRepository() (domain.PinRepository, error) {
	repo, ok := t.Store.(domain.PinRepository)
	if !ok || t.Security == nil || t.Security.Identity == nil {
		return nil, fmt.Errorf("authenticated shared pins are unavailable")
	}
	return repo, nil
}
func (t *Service) pinMessage(save domain.PinSave) error {
	repo, err := t.pinRepository()
	if err != nil {
		return err
	}
	if save.PeerID == "" || len(save.PeerID) > 256 || save.MessageID == "" || len(save.MessageID) > 200 {
		return fmt.Errorf("invalid pin request")
	}
	actor := t.Security.Identity.ID
	target, _, err := repo.PinEvidence(save.PeerID, save.MessageID)
	if err != nil {
		return err
	}
	contexts := map[string]domain.ClearContext{}
	var revision uint64
	if target.Scope == "direct" {
		if actor != target.Author && actor != target.Recipient {
			return fmt.Errorf("device is outside this conversation")
		}
		remote := target.Author
		if remote == actor {
			remote = target.Recipient
		}
		ctx, e := t.Security.ClearContext(remote)
		if e != nil {
			return fmt.Errorf("paired device unavailable")
		}
		contexts[remote] = ctx
	} else {
		if target.Group == nil || t.Groups == nil || t.Security.ValidateGroup(*target.Group) != nil {
			return fmt.Errorf("signed group evidence unavailable")
		}
		if target.Group.OwnerDeviceID != actor {
			return fmt.Errorf("only the signed group owner can manage shared pins")
		}
		current, ok := t.Groups.GetGroupRecord(target.Conversation)
		if !ok || current.Hidden || domain.GroupState(current) != "active" || t.Security.ValidateGroup(current.Group) != nil || current.Group.Revision != target.Group.Revision || current.Group.OwnerDeviceID != actor {
			return fmt.Errorf("group membership changed")
		}
		revision = current.Group.Revision
		for _, member := range current.Group.Members {
			if member.DeviceID == actor {
				continue
			}
			ctx, e := t.Security.ClearContext(member.DeviceID)
			if e != nil {
				return fmt.Errorf("review pairing for every current group member")
			}
			contexts[member.DeviceID] = ctx
		}
	}
	if len(contexts) == 0 {
		return fmt.Errorf("there are no other paired participants")
	}
	return t.Security.AuthorizeEdits(contexts, func() error { return repo.QueueSharedPin(actor, target, save, contexts, revision) })
}
func (t *Service) ReceiveSharedPin(ctx domain.ClearContext, req domain.PinRequest) (domain.PinReply, error) {
	t.AcceptMu.Lock()
	repo, err := t.pinRepository()
	reply := domain.PinReply{Request: req, Result: "rejected"}
	if err == nil && req.Scope == "group" {
		if t.Groups == nil {
			err = fmt.Errorf("group history unavailable")
		} else {
			target, _, e := repo.PinEvidence("group:"+req.Conversation, req.MessageID)
			current, ok := t.Groups.GetGroupRecord(req.Conversation)
			if e != nil || !ok || current.Hidden || domain.GroupState(current) != "active" || target.Group == nil || t.Security.ValidateGroup(*target.Group) != nil || t.Security.ValidateGroup(current.Group) != nil {
				err = fmt.Errorf("signed group evidence is no longer current")
			}
		}
	}
	if err == nil {
		err = t.Security.AuthorizeEdits(map[string]domain.ClearContext{ctx.Remote: ctx}, func() error { var e error; reply.Result, e = repo.ReceiveSharedPin(ctx, req); return e })
	}
	t.AcceptMu.Unlock()
	if err == nil && reply.Result == "applied" {
		peer := ctx.Peer
		if req.Scope == "group" {
			peer = "group:" + req.Conversation
		}
		t.sharedChanged(peer)
	}
	return reply, err
}
func (t *Service) RunSharedPins(parent context.Context) func() {
	return runAuthorJobs(parent, func() []domain.PinRequest {
		repo, e := t.pinRepository()
		if e != nil {
			return nil
		}
		return repo.PendingSharedPins()
	}, func(r domain.PinRequest) string { return r.Original + ":" + r.Recipient }, func(r domain.PinRequest) string { return r.Recipient }, t.deliverSharedPin)
}
func (t *Service) deliverSharedPin(req domain.PinRequest) {
	repo, err := t.pinRepository()
	if err != nil {
		return
	}
	result := "not-confirmed"
	t.AcceptMu.Lock()
	if err = repo.CheckSharedPin(req); err == nil {
		var current domain.ClearContext
		current, err = t.Security.ClearContext(req.Recipient)
		if err == nil && current.Pairing == req.Pairing {
			err = t.Security.AuthorizeEdits(map[string]domain.ClearContext{current.Remote: current}, func() error { return repo.CheckSharedPin(req) })
		} else {
			err = fmt.Errorf("pin pairing changed")
		}
	}
	t.AcceptMu.Unlock()
	if err == nil {
		if reply, e := t.Security.ExchangePin(req); e == nil {
			result = reply.Result
		}
	}
	t.AcceptMu.Lock()
	current, e := t.Security.ClearContext(req.Recipient)
	changed := false
	if e == nil && current.Pairing == req.Pairing {
		_ = t.Security.AuthorizeEdits(map[string]domain.ClearContext{current.Remote: current}, func() error { var x error; changed, x = repo.MarkSharedPin(req, result); return x })
	} else {
		changed, _ = repo.MarkSharedPin(req, "approval-changed")
	}
	t.AcceptMu.Unlock()
	if changed {
		if req.Scope == "group" {
			t.sharedChanged("group:" + req.Conversation)
		} else if peer, ok := repo.PinPeerForOriginal(req.Original); ok {
			t.sharedChanged(peer)
		}
	}
}
