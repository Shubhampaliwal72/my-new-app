package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func (t *Service) SaveSharedEdit(req domain.SharedEditSave) error {
	t.AcceptMu.Lock()
	err := t.saveSharedEdit(req)
	t.AcceptMu.Unlock()
	if err == nil {
		t.sharedChanged(req.PeerID)
	}
	return err
}
func (t *Service) saveSharedEdit(req domain.SharedEditSave) error {
	if t.Security == nil {
		return fmt.Errorf("authenticated shared editing unavailable")
	}
	repo, ok := t.Store.(domain.SharedEditRepository)
	if !ok {
		return fmt.Errorf("shared edit storage unavailable")
	}
	if req.PeerID == "" || len(req.PeerID) > 256 || req.MessageID == "" || len(req.MessageID) > 200 {
		return fmt.Errorf("invalid edit scope")
	}
	o, err := repo.SharedOriginal(req.PeerID, req.MessageID)
	if err != nil {
		return err
	}
	contexts := map[string]domain.ClearContext{}
	ids := []string{o.Recipient}
	if o.Scope == "group" {
		if t.Groups == nil || o.Group == nil {
			return fmt.Errorf("group unavailable")
		}
		g, ok := t.Groups.GetGroupRecord(o.Group.ID)
		if !ok || t.Security.ValidateGroup(*o.Group) != nil || t.Security.ValidateGroup(g.Group) != nil {
			return fmt.Errorf("group evidence unavailable")
		}
		ids = nil
		for _, old := range o.Group.Members {
			for _, current := range g.Group.Members {
				if old.DeviceID != o.Author && old.DeviceID == current.DeviceID && old.ID == current.ID && old.JoinedRevision == current.JoinedRevision {
					ids = append(ids, old.DeviceID)
				}
			}
		}
	}
	for _, id := range ids {
		ctx, e := t.Security.ClearContext(id)
		if e != nil {
			return fmt.Errorf("review pairing for every intended original recipient")
		}
		contexts[id] = ctx
	}
	ctx := domain.ClearContext{Owner: t.Security.Identity.ID, Peer: req.PeerID}
	err = t.Security.AuthorizeEdits(contexts, func() error { return repo.QueueSharedEdit(ctx, req, contexts) })
	return err
}
func (t *Service) ReceiveSharedEdit(ctx domain.ClearContext, req domain.EditRequest) (domain.EditReply, error) {
	t.AcceptMu.Lock()
	reply, err := t.receiveSharedEdit(ctx, req)
	t.AcceptMu.Unlock()
	if err == nil && reply.Result == "applied" {
		t.sharedChanged("")
	}
	return reply, err
}
func (t *Service) receiveSharedEdit(ctx domain.ClearContext, req domain.EditRequest) (domain.EditReply, error) {
	var reply domain.EditReply
	repo, ok := t.Store.(domain.SharedEditRepository)
	if !ok || t.Security == nil {
		return reply, fmt.Errorf("shared editing unavailable")
	}
	contexts := map[string]domain.ClearContext{ctx.Remote: ctx}
	if o, current, found := repo.SharedEditEvidence(req.Original); found && o.Group != nil {
		if t.Security.ValidateGroup(*o.Group) != nil || t.Security.ValidateGroup(current) != nil {
			return reply, fmt.Errorf("group owner evidence is not currently trusted")
		}
		if owner := o.Group.OwnerDeviceID; owner != ctx.Owner && owner != ctx.Remote {
			ownerContext, err := t.Security.ClearContext(owner)
			if err != nil {
				return reply, err
			}
			contexts[owner] = ownerContext
		}
	}
	err := t.Security.AuthorizeEdits(contexts, func() error { var e error; reply, e = repo.ReceiveSharedEdit(ctx, req); return e })
	return reply, err
}
func (t *Service) sharedChanged(peer string) {
	if t.Publisher == nil {
		return
	}
	// Existing renderer history invalidation topic; no duplicate socket/poller.
	if strings.HasPrefix(peer, "group:") {
		t.Publisher.BroadcastTopic("/topic/groups", map[string]string{"groupId": strings.TrimPrefix(peer, "group:")})
	}
	t.Publisher.BroadcastTopic("/topic/messages/edited", map[string]string{"peerId": peer})
}
