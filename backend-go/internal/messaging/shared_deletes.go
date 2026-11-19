package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (t *Service) deletionRepository() (domain.SharedDeleteRepository, error) {
	repo, ok := t.Store.(domain.SharedDeleteRepository)
	if !ok || t.Security == nil {
		return nil, fmt.Errorf("authenticated shared deletion unavailable")
	}
	return repo, nil
}
func (t *Service) deleteContexts(e domain.DeleteEvidence) (map[string]domain.ClearContext, error) {
	ids := []string{e.Proof.Recipient}
	if e.Proof.Group != nil {
		ids = nil
		for _, old := range e.Proof.Group.Members {
			for _, m := range e.Current.Members {
				if old.DeviceID != e.Proof.Author && old.DeviceID == m.DeviceID && old.ID == m.ID && old.JoinedRevision == m.JoinedRevision {
					ids = append(ids, old.DeviceID)
				}
			}
		}
	}
	contexts := map[string]domain.ClearContext{}
	for _, id := range ids {
		ctx, err := t.Security.ClearContext(id)
		if err != nil {
			return nil, fmt.Errorf("review pairing for every intended original recipient")
		}
		contexts[id] = ctx
	}
	return contexts, nil
}

// Group owner trust and target generations remain locked through disk commit.
func (t *Service) authorizeDelete(e domain.DeleteEvidence, targets map[string]domain.ClearContext, action func() error) error {
	contexts := map[string]domain.ClearContext{}
	for id, c := range targets {
		contexts[id] = c
	}
	if e.Proof.Group != nil {
		if t.Security.ValidateGroup(*e.Proof.Group) != nil || t.Security.ValidateGroup(e.Current) != nil {
			return fmt.Errorf("group owner evidence is not currently trusted")
		}
		owner := e.Proof.Group.OwnerDeviceID
		if owner != t.Security.Identity.ID {
			ctx, err := t.Security.ClearContext(owner)
			if err != nil {
				return err
			}
			contexts[owner] = ctx
		}
	}
	return t.Security.AuthorizeEdits(contexts, action)
}
func validDeleteSave(r domain.DeleteSave) bool {
	return r.PeerID != "" && len(r.PeerID) <= 256 && r.MessageID != "" && len(r.MessageID) <= 200 && domain.ClearHex(r.Original, 32)
}
func (t *Service) ReviewSharedDelete(req domain.DeleteSave) (domain.DeleteReview, error) {
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	var review domain.DeleteReview
	repo, err := t.deletionRepository()
	if err != nil {
		return review, err
	}
	if !validDeleteSave(req) {
		return review, fmt.Errorf("invalid deletion scope")
	}
	e, err := repo.DeleteEvidence(req.PeerID, req.MessageID, req.Original)
	if err != nil {
		return review, err
	}
	targets, err := t.deleteContexts(e)
	if err != nil {
		return review, err
	}
	ctx := domain.ClearContext{Owner: t.Security.Identity.ID, Peer: req.PeerID}
	err = t.authorizeDelete(e, targets, func() error { var err error; review, err = repo.ReviewSharedDelete(ctx, req, targets); return err })
	return review, err
}
func (t *Service) SaveSharedDelete(req domain.DeleteSave) error {
	t.AcceptMu.Lock()
	err := t.saveSharedDelete(req)
	t.AcceptMu.Unlock()
	if err == nil {
		t.sharedChanged(req.PeerID)
	}
	return err
}
func (t *Service) saveSharedDelete(req domain.DeleteSave) error {
	repo, err := t.deletionRepository()
	if err != nil {
		return err
	}
	if !validDeleteSave(req) || !domain.ClearHex(req.ExpectedReview, 32) {
		return fmt.Errorf("review deletion before confirming")
	}
	e, err := repo.DeleteEvidence(req.PeerID, req.MessageID, req.Original)
	if err != nil {
		return err
	}
	targets, err := t.deleteContexts(e)
	if err != nil {
		return err
	}
	ctx := domain.ClearContext{Owner: t.Security.Identity.ID, Peer: req.PeerID}
	return t.authorizeDelete(e, targets, func() error { return repo.QueueSharedDelete(ctx, req, targets) })
}
func (t *Service) ReceiveSharedDelete(ctx domain.ClearContext, req domain.DeleteRequest) (domain.DeleteReply, error) {
	t.AcceptMu.Lock()
	repo, err := t.deletionRepository()
	reply := domain.DeleteReply{Request: req, Result: "rejected"}
	if err == nil {
		e, found := repo.SharedDeleteEvidence(req.Original)
		if !found {
			reply.Result = "unavailable"
		} else {
			err = t.authorizeDelete(e, map[string]domain.ClearContext{ctx.Remote: ctx}, func() error { var e error; reply, e = repo.ReceiveSharedDelete(ctx, req); return e })
		}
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
func (t *Service) SharedDeletionStatuses(peer string) []domain.SharedDeleteStatus {
	repo, err := t.deletionRepository()
	if err != nil {
		return []domain.SharedDeleteStatus{}
	}
	return repo.SharedDeletionStatuses(peer)
}
