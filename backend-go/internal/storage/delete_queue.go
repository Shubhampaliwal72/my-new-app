package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
	"time"
)

func deletionReview(d *historySnapshot, ctx domain.ClearContext, req domain.DeleteSave, contexts map[string]domain.ClearContext) (domain.DeleteReview, domain.DeleteEvidence, error) {
	e, err := deleteEvidence(d, req.PeerID, req.MessageID, req.Original)
	v := domain.DeleteReview{}
	if err != nil || !e.Eligible || e.Proof.Author != ctx.Owner {
		return v, e, fmt.Errorf("only your verified delivered originals can be withdrawn")
	}
	revision := uint64(0)
	allowed := map[string]bool{}
	if e.Proof.Scope == "direct" {
		allowed[e.Proof.Recipient] = true
	} else {
		revision = e.Current.Revision
		if e.Proof.Group == nil {
			return v, e, fmt.Errorf("group evidence unavailable")
		}
		for _, m := range e.Proof.Group.Members {
			if m.DeviceID != e.Proof.Author && sameEditMember(*e.Proof.Group, e.Current, m.DeviceID) {
				allowed[m.DeviceID] = true
			}
		}
		v.Excluded = len(e.Proof.Group.Members) - 1 - len(allowed)
	}
	if len(allowed) == 0 || len(allowed) > 31 || len(contexts) != len(allowed) {
		return v, e, fmt.Errorf("review pairing for every eligible original recipient")
	}
	targets := map[string]domain.EditTarget{}
	for id := range allowed {
		c, ok := contexts[id]
		if !ok || c.Owner != ctx.Owner || c.Remote != id || !domain.ClearHex(c.Pairing, 32) || deleteScope(d, e.Proof, ctx.Owner, id, revision) != nil {
			return v, e, fmt.Errorf("recipient scope changed; review again")
		}
		if e.Proof.Scope == "direct" && c.Peer != req.PeerID {
			return v, e, fmt.Errorf("conversation identity changed")
		}
		targets[id] = domain.EditTarget{Peer: c.Peer, Pairing: c.Pairing}
	}
	previous := ""
	if r, ok := d.SharedDeletes.Records[e.Original]; ok && len(r.Attempts) > 0 {
		previous = r.Attempts[len(r.Attempts)-1].ID
	}
	raw, _ := json.Marshal(struct {
		Original, Revision, Peer, Message, GroupRevision, Previous string
		Targets                                                    map[string]domain.EditTarget
	}{e.Original, e.Revision, req.PeerID, req.MessageID, strconv.FormatUint(revision, 10), previous, targets})
	digest := sha256.Sum256(raw)
	v.Original = e.Original
	v.MessageID = req.MessageID
	v.PeerID = req.PeerID
	v.Token = hex.EncodeToString(digest[:])
	v.Preview = e.Preview
	v.Intended = len(targets)
	v.Terminal = e.Terminal
	return v, e, nil
}
func (s *Store) ReviewSharedDelete(ctx domain.ClearContext, req domain.DeleteSave, contexts map[string]domain.ClearContext) (domain.DeleteReview, error) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	v, _, err := deletionReview(s.deleteSnapshotLocked(), ctx, req, contexts)
	return v, err
}
func (s *Store) QueueSharedDelete(ctx domain.ClearContext, req domain.DeleteSave, contexts map[string]domain.ClearContext) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		review, e, err := deletionReview(d, ctx, req, contexts)
		if err != nil {
			return false, err
		}
		if req.ExpectedReview != review.Token || req.Original != review.Original {
			return false, fmt.Errorf("message or recipients changed; review deletion again")
		}
		active := 0
		for _, r := range d.SharedDeletes.Records {
			if deleteActive(r) {
				active++
			}
		}
		record, exists := d.SharedDeletes.Records[e.Original]
		if active >= domain.DeleteJobLimit && !deleteActive(record) {
			return false, fmt.Errorf("64 withdrawals await confirmation; resolve them before deleting another message")
		}
		if len(record.Attempts) >= 64 {
			return false, fmt.Errorf("withdrawal review limit reached; existing requests remain saved")
		}
		token, err := domain.NewEditOrigin()
		if err != nil {
			return false, err
		}
		if !exists {
			operation, err := domain.NewEditOrigin()
			if err != nil {
				return false, err
			}
			record = domain.DeleteRecord{Proof: e.Proof, Peer: req.PeerID, Operation: operation.Nonce, DeletedAt: time.Now().UnixMilli()}
		}
		attempt := domain.DeleteAttempt{ID: token.Nonce, GroupRevision: e.Current.Revision, Targets: map[string]domain.EditTarget{}}
		if e.Proof.Scope == "direct" {
			attempt.GroupRevision = 0
		}
		for id, c := range contexts {
			attempt.Targets[id] = domain.EditTarget{Peer: c.Peer, Pairing: c.Pairing, State: "pending"}
		}
		// Previous attempt manifests/outcomes are retained, but only latest is sent.
		record.Attempts = append(record.Attempts, attempt)
		d.SharedDeletes.Records[e.Original] = record
		purgeWithdrawal(d, e.Original, record)
		return true, nil
	}, s.applyDeleteCandidate)
}
func deleteRequest(key string, r domain.DeleteRecord, a domain.DeleteAttempt, id string, t domain.EditTarget) domain.DeleteRequest {
	conversation := ""
	if r.Proof.Group != nil {
		conversation = r.Proof.Group.ID
	}
	return domain.DeleteRequest{Kind: "author-delete", Version: 1, Operation: r.Operation, Attempt: a.ID, Sender: r.Proof.Author, Recipient: id, Pairing: t.Pairing, Original: key, Scope: r.Proof.Scope, Conversation: conversation, GroupRevision: strconv.FormatUint(a.GroupRevision, 10)}
}
func (s *Store) PendingSharedDeletes() []domain.DeleteRequest {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var list []domain.DeleteRequest
	for key, r := range s.SharedDeletes.Records {
		if r.Proof.Author != s.Clear.Owner || len(r.Attempts) == 0 {
			continue
		}
		a := r.Attempts[len(r.Attempts)-1]
		for id, t := range a.Targets {
			if t.State == "pending" || t.State == "not-confirmed" {
				list = append(list, deleteRequest(key, r, a, id, t))
			}
		}
	}
	return list
}
func (s *Store) applyDeleteCandidate(d *historySnapshot) {
	s.Messages = d.Messages
	s.LocalEdits = d.LocalEdits
	s.Groups = map[string]domain.GroupRecord{}
	for _, g := range d.Groups {
		s.Groups[g.Group.ID] = g
	}
}
