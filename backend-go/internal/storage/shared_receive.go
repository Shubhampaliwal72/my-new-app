package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (s *Store) ReceiveSharedEdit(ctx domain.ClearContext, req domain.EditRequest) (domain.EditReply, error) {
	reply := domain.EditReply{Request: req, Result: "rejected"}
	if req.Validate() != nil || req.Sender != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return reply, fmt.Errorf("edit identity changed")
	}
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		if _, withdrawn := d.SharedDeletes.Records[req.Original]; withdrawn {
			reply.Result = "unavailable"
			return false, nil
		}
		r, found := d.SharedEdits.Records[req.Original]
		if !found || r.Invalidated || r.Original == nil {
			reply.Result = "unavailable"
			return false, nil
		}
		o, exists := snapshotEditOriginal(d, req.Original)
		if !exists || o.Author != ctx.Remote || o.Scope == "direct" && r.Peer != ctx.Peer {
			reply.Result = "unavailable"
			return false, nil
		}
		if err := editScope(d, o, ctx.Owner, ctx.Remote, req.GroupRevision); err != nil {
			reply.Result = "scope-changed"
			return false, nil
		}
		current, _ := domain.EditRevision(r.Revision)
		incoming, _ := domain.EditRevision(req.Revision)
		if incoming < current {
			reply.Result = "superseded"
			return false, nil
		}
		if incoming == current {
			if r.Hash == req.Hash {
				reply.Result = "already-applied"
			} else {
				reply.Result = "conflict"
			}
			return false, nil
		}
		r.Revision = req.Revision
		r.Hash = req.Hash
		r.Operation = req.Operation
		r.Body = req.Body
		r.EditedAt = time.Now().UnixMilli()
		r.GroupRevision = req.GroupRevision
		d.SharedEdits.Records[req.Original] = r
		reply.Result = "applied"
		return true, nil
	}, s.applySharedCandidate)
	if err != nil {
		reply.Result = "rejected"
	}
	return reply, err
}

func (s *Store) MarkSharedEdit(req domain.EditRequest, result string) error {
	_, err := s.MarkSharedEditResult(req, result)
	return err
}
func (s *Store) MarkSharedEditResult(req domain.EditRequest, result string) (bool, error) {
	changed := false
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.SharedEdits.Records[req.Original]
		if !ok || r.Invalidated || r.Revision != req.Revision || r.Operation != req.Operation || r.Hash != req.Hash {
			return false, nil
		}
		target, ok := r.Targets[req.Recipient]
		if !ok || target.Pairing != req.Pairing {
			return false, nil
		}
		state := "not-confirmed"
		if result == "applied" || result == "already-applied" {
			state = "confirmed"
		}
		if result == "scope-changed" || result == "unavailable" || result == "conflict" || result == "rejected" || result == "unsupported" || result == "approval-changed" {
			state = "paused"
		}
		if target.State == "confirmed" || target.State == state && target.Result == result {
			return false, nil
		}
		if state == "confirmed" && editScope(d, r.Original, req.Sender, req.Recipient, req.GroupRevision) != nil {
			state = "paused"
			result = "scope-changed"
		}
		target.State = state
		target.Result = result
		r.Targets[req.Recipient] = target
		d.SharedEdits.Records[req.Original] = r
		changed = true
		return true, nil
	}, s.applySharedCandidate)
	return changed && err == nil, err
}
