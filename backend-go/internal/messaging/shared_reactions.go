package messaging

import (
	"context"
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (t *Service) ReactToMessage(req domain.ReactionSave) error {
	t.AcceptMu.Lock()
	err := t.reactToMessage(req)
	t.AcceptMu.Unlock()
	if err == nil {
		t.sharedChanged(req.PeerID)
	}
	return err
}

func (t *Service) reactionRepository() (domain.ReactionRepository, error) {
	repo, ok := t.Store.(domain.ReactionRepository)
	if !ok || t.Security == nil || t.Security.Identity == nil {
		return nil, fmt.Errorf("authenticated reactions are unavailable")
	}
	return repo, nil
}

func sameReactionMember(original, current domain.Group, id string) bool {
	var old, now *domain.GroupMember
	for i := range original.Members {
		if original.Members[i].DeviceID == id {
			old = &original.Members[i]
			break
		}
	}
	for i := range current.Members {
		if current.Members[i].DeviceID == id {
			now = &current.Members[i]
			break
		}
	}
	return old != nil && now != nil && old.ID == now.ID && old.DeviceID == now.DeviceID && old.JoinedRevision == now.JoinedRevision
}

func (t *Service) reactToMessage(req domain.ReactionSave) error {
	repo, err := t.reactionRepository()
	if err != nil {
		return err
	}
	if req.PeerID == "" || len(req.PeerID) > 256 || req.MessageID == "" || len(req.MessageID) > 200 || !domain.ValidReactionEmoji(req.Emoji) {
		return fmt.Errorf("invalid reaction")
	}
	actor := t.Security.Identity.ID
	target, _, err := repo.ReactionEvidence(req.PeerID, req.MessageID)
	if err != nil {
		return err
	}
	contexts := map[string]domain.ClearContext{}
	var groupRevision uint64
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
			return fmt.Errorf("the paired device is unavailable")
		}
		contexts[remote] = ctx
	} else {
		if target.Group == nil || t.Groups == nil || t.Security.ValidateGroup(*target.Group) != nil {
			return fmt.Errorf("signed group evidence is unavailable")
		}
		current, ok := t.Groups.GetGroupRecord(target.Conversation)
		if !ok || current.Hidden || domain.GroupState(current) != "active" || t.Security.ValidateGroup(current.Group) != nil || !sameReactionMember(*target.Group, current.Group, actor) {
			return fmt.Errorf("group membership changed")
		}
		groupRevision = current.Group.Revision
		for _, member := range target.Group.Members {
			if member.DeviceID == actor || !sameReactionMember(*target.Group, current.Group, member.DeviceID) {
				continue
			}
			ctx, e := t.Security.ClearContext(member.DeviceID)
			if e != nil {
				return fmt.Errorf("review pairing for every intended group member")
			}
			contexts[member.DeviceID] = ctx
		}
	}
	if len(contexts) == 0 {
		return fmt.Errorf("there are no other paired participants in this conversation")
	}
	return t.Security.AuthorizeEdits(contexts, func() error { return repo.QueueSharedReaction(actor, target, req, contexts, groupRevision) })
}

func (t *Service) ReceiveSharedReaction(ctx domain.ClearContext, req domain.ReactionRequest) (domain.ReactionReply, error) {
	t.AcceptMu.Lock()
	repo, err := t.reactionRepository()
	reply := domain.ReactionReply{Request: req, Result: "rejected"}
	if err == nil && req.Scope == "group" {
		if t.Groups == nil {
			err = fmt.Errorf("group history is unavailable")
		}
	}
	if err == nil && req.Scope == "group" {
		target, _, evidenceErr := repo.ReactionEvidence("group:"+req.Conversation, req.MessageID)
		current, ok := t.Groups.GetGroupRecord(req.Conversation)
		if evidenceErr != nil || !ok || current.Hidden || domain.GroupState(current) != "active" || target.Group == nil || t.Security.ValidateGroup(*target.Group) != nil || t.Security.ValidateGroup(current.Group) != nil {
			err = fmt.Errorf("signed group evidence is no longer current")
		}
	}
	if err == nil {
		err = t.Security.AuthorizeEdits(map[string]domain.ClearContext{ctx.Remote: ctx}, func() error {
			var e error
			reply.Result, e = repo.ReceiveSharedReaction(ctx, req)
			return e
		})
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

func (t *Service) RunSharedReactions(parent context.Context) func() {
	return runAuthorJobs(parent, func() []domain.ReactionRequest {
		repo, err := t.reactionRepository()
		if err != nil {
			return nil
		}
		return repo.PendingSharedReactions()
	}, func(r domain.ReactionRequest) string { return r.Original + ":" + r.Recipient }, func(r domain.ReactionRequest) string { return r.Recipient }, t.deliverSharedReaction)
}

func (t *Service) deliverSharedReaction(req domain.ReactionRequest) {
	repo, err := t.reactionRepository()
	if err != nil {
		return
	}
	result := "not-confirmed"
	t.AcceptMu.Lock()
	if err = repo.CheckSharedReaction(req); err != nil {
		result = "scope-changed"
	} else {
		var current domain.ClearContext
		current, err = t.Security.ClearContext(req.Recipient)
		if err == nil && current.Pairing == req.Pairing {
			err = t.Security.AuthorizeEdits(map[string]domain.ClearContext{current.Remote: current}, func() error { return repo.CheckSharedReaction(req) })
		} else {
			err = fmt.Errorf("reaction pairing changed")
		}
		if err != nil {
			result = "approval-changed"
		}
	}
	t.AcceptMu.Unlock()
	if err == nil {
		if reply, sendErr := t.Security.ExchangeReaction(req); sendErr == nil {
			result = reply.Result
		}
	}
	t.AcceptMu.Lock()
	current, e := t.Security.ClearContext(req.Recipient)
	changed := false
	if e == nil && current.Pairing == req.Pairing {
		_ = t.Security.AuthorizeEdits(map[string]domain.ClearContext{current.Remote: current}, func() error {
			var markErr error
			changed, markErr = repo.MarkSharedReaction(req, result)
			return markErr
		})
	} else {
		changed, _ = repo.MarkSharedReaction(req, "approval-changed")
	}
	t.AcceptMu.Unlock()
	if changed {
		if req.Scope == "group" {
			t.sharedChanged("group:" + req.Conversation)
		} else if peer, ok := repo.ReactionPeerForOriginal(req.Original); ok {
			t.sharedChanged(peer)
		}
	}
}
