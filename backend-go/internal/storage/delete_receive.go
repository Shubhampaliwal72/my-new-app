package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (s *Store) ReceiveSharedDelete(ctx domain.ClearContext, req domain.DeleteRequest) (domain.DeleteReply, error) {
	reply := domain.DeleteReply{Request: req, Result: "rejected"}
	if req.Validate() != nil || req.Sender != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return reply, fmt.Errorf("deletion identity changed")
	}
	peer := ctx.Peer
	if req.Scope == "group" {
		peer = "group:" + req.Conversation
	}
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		e, err := deleteEvidenceByKey(d, peer, req.Original)
		if err != nil || e.Proof.Author != ctx.Remote {
			reply.Result = "unavailable"
			return false, nil
		}
		revision, _ := domain.EditRevision(req.GroupRevision)
		if e.Proof.Scope != req.Scope || e.Proof.Group != nil && e.Proof.Group.ID != req.Conversation || deleteScope(d, e.Proof, ctx.Owner, ctx.Remote, revision) != nil {
			reply.Result = "scope-changed"
			return false, nil
		}
		if r, ok := d.SharedDeletes.Records[req.Original]; ok {
			if r.Operation != req.Operation {
				return false, nil
			}
			reply.Result = "already-applied"
			return false, nil
		}
		record := domain.DeleteRecord{Proof: e.Proof, Peer: peer, Operation: req.Operation, DeletedAt: time.Now().UnixMilli(), Attempts: []domain.DeleteAttempt{}}
		d.SharedDeletes.Records[req.Original] = record
		purgeWithdrawal(d, req.Original, record)
		reply.Result = "applied"
		return true, nil
	}, s.applyDeleteCandidate)
	if err != nil {
		reply.Result = "rejected"
	}
	return reply, err
}
func deleteEvidenceByKey(d *historySnapshot, peer, key string) (domain.DeleteEvidence, error) {
	if r, ok := d.SharedDeletes.Records[key]; ok && r.Peer == peer {
		return deleteEvidence(d, peer, r.Proof.ID, key)
	}
	if len(peer) > 6 && peer[:6] == "group:" {
		for _, g := range d.Groups {
			if "group:"+g.Group.ID == peer {
				for _, m := range g.Messages {
					if groupDeleteKey(m) == key {
						return deleteEvidence(d, peer, m.ID, key)
					}
				}
			}
		}
	} else {
		for _, m := range d.Messages[peer] {
			if directDeleteKey(m) == key {
				return deleteEvidence(d, peer, m.ID, key)
			}
		}
	}
	return domain.DeleteEvidence{}, fmt.Errorf("original unavailable")
}
func purgeWithdrawal(d *historySnapshot, key string, r domain.DeleteRecord) {
	for peer, list := range d.Messages {
		if peer != r.Peer {
			continue
		}
		for _, m := range list {
			if directDeleteKey(m) != key {
				continue
			}
			pruneReactionsForMessage(d, peer, m.ID)
			invalidateSharedOriginal(d.SharedEdits, m.EditProvenance)
			m.WithdrawalKey = key
			m.Body = ""
			m.FileAttachment = nil
			m.EditProvenance = nil
			m.DeleteProvenance = nil
			delete(d.LocalEdits[peer], m.ID)
		}
	}
	for i := range d.Groups {
		g := &d.Groups[i]
		if "group:"+g.Group.ID != r.Peer {
			continue
		}
		for j := range g.Messages {
			m := &g.Messages[j]
			if groupDeleteKey(*m) != key {
				continue
			}
			pruneReactionsForMessage(d, r.Peer, m.ID)
			invalidateSharedOriginal(d.SharedEdits, m.EditProvenance)
			m.WithdrawalKey = key
			m.Body = ""
			m.FileAttachment = nil
			m.EditProvenance = nil
			m.DeleteProvenance = nil
			delete(d.LocalEdits[r.Peer], m.ID)
		}
		for id, m := range g.Outbox {
			if m.GroupEnvelope != nil && m.GroupEnvelope.Message != nil {
				original := m.GroupEnvelope.Message
				if original.ID == r.Proof.ID && messageNonce(original.EditOrigin, original.DeleteOrigin) == r.Proof.Nonce {
					delete(g.Outbox, id)
				}
			}
		}
	}
}
func checkDelete(d *historySnapshot, req domain.DeleteRequest) error {
	r, ok := d.SharedDeletes.Records[req.Original]
	if !ok || len(r.Attempts) == 0 {
		return fmt.Errorf("withdrawal unavailable")
	}
	a := r.Attempts[len(r.Attempts)-1]
	t, ok := a.Targets[req.Recipient]
	if !ok || deleteRequest(req.Original, r, a, req.Recipient, t) != req {
		return fmt.Errorf("withdrawal attempt changed")
	}
	revision, _ := domain.EditRevision(req.GroupRevision)
	return deleteScope(d, r.Proof, req.Sender, req.Recipient, revision)
}
func (s *Store) CheckSharedDelete(req domain.DeleteRequest) error {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	return checkDelete(s.deleteSnapshotLocked(), req)
}
func (s *Store) MarkSharedDeleteResult(req domain.DeleteRequest, result string) (bool, error) {
	changed := false
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.SharedDeletes.Records[req.Original]
		if !ok || len(r.Attempts) == 0 {
			return false, nil
		}
		i := len(r.Attempts) - 1
		a := r.Attempts[i]
		t, ok := a.Targets[req.Recipient]
		if !ok || deleteRequest(req.Original, r, a, req.Recipient, t) != req || t.State == "confirmed" {
			return false, nil
		}
		state := "not-confirmed"
		if result == "applied" || result == "already-applied" {
			state = "confirmed"
		}
		if result == "scope-changed" || result == "approval-changed" || result == "rejected" || result == "unsupported" || result == "unavailable" {
			state = "paused"
		}
		if state == "confirmed" && checkDelete(d, req) != nil {
			state = "paused"
			result = "scope-changed"
		}
		if t.State == state && t.Result == result {
			return false, nil
		}
		t.State = state
		t.Result = result
		a.Targets[req.Recipient] = t
		r.Attempts[i] = a
		d.SharedDeletes.Records[req.Original] = r
		changed = true
		return true, nil
	}, s.applyDeleteCandidate)
	return changed && err == nil, err
}
