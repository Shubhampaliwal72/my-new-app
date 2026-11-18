package storage

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
	"time"
)

func (s *Store) QueueSharedEdit(ctx domain.ClearContext, req domain.SharedEditSave, contexts map[string]domain.ClearContext) error {
	if !domain.ValidEditText(req.Body) {
		return fmt.Errorf("enter 1–20,000 characters")
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		o, eligible := originalInScope(d, req.PeerID, req.MessageID)
		if !eligible || o == nil || o.Author != ctx.Owner {
			return false, fmt.Errorf("original is not eligible for author editing")
		}
		key := domain.EditFingerprint(*o)
		r, found := d.SharedEdits.Records[key]
		if !found || r.Invalidated || r.Revision != req.ExpectedRevision {
			return false, fmt.Errorf("shared text changed; keep your draft and reopen the editor")
		}
		n, e := domain.EditRevision(r.Revision)
		if e != nil || n == ^uint64(0) {
			return false, fmt.Errorf("author revision exhausted")
		}
		active := 0
		for _, old := range d.SharedEdits.Records {
			for _, t := range old.Targets {
				if t.State != "confirmed" {
					active++
					break
				}
			}
		}
		wasActive := false
		for _, t := range r.Targets {
			wasActive = wasActive || t.State != "confirmed"
		}
		if active >= domain.EditJobLimit && !wasActive {
			return false, fmt.Errorf("64 edits await confirmation; resolve them before editing another message")
		}
		groupRevision := uint64(0)
		targets := map[string]domain.EditTarget{}
		if o.Scope == "group" {
			g, e := editGroup(d, o)
			if e != nil {
				return false, e
			}
			groupRevision = g.Group.Revision
			// The original must have reached every original recipient before editing.
			for _, m := range g.Messages {
				if m.ID == o.ID {
					for _, old := range o.Group.Members {
						if old.DeviceID != o.Author && m.Deliveries[old.ID] != "DELIVERED" && m.Deliveries[old.ID] != "READ" {
							return false, fmt.Errorf("wait for original delivery to every original recipient")
						}
					}
				}
			}
		}
		for id, c := range contexts {
			if c.Owner != ctx.Owner || c.Remote != id || editScope(d, o, c.Owner, id, groupRevision) != nil {
				return false, fmt.Errorf("review changed recipient scope")
			}
			if o.Scope == "direct" && id != o.Recipient {
				return false, fmt.Errorf("recipient key changed")
			}
			targets[id] = domain.EditTarget{Peer: c.Peer, Pairing: c.Pairing, State: "pending"}
		}
		if len(targets) == 0 || len(targets) > 31 {
			return false, fmt.Errorf("no eligible original recipients")
		}
		if o.Scope == "direct" && len(targets) != 1 {
			return false, fmt.Errorf("invalid direct audience")
		}
		token, e := domain.NewEditOrigin()
		if e != nil {
			return false, e
		}
		r.Revision = strconv.FormatUint(n+1, 10)
		r.Operation = token.Nonce
		r.Body = req.Body
		r.Hash = domain.EditHash(key, r.Revision, r.Body)
		r.EditedAt = time.Now().UnixMilli()
		r.Targets = targets
		r.GroupRevision = groupRevision
		for id, t := range targets {
			wire := editRequest(key, r, id, t)
			raw, e := json.Marshal(wire)
			if e != nil || len(raw) > domain.EditFrameLimit || wire.Validate() != nil {
				return false, fmt.Errorf("edit exceeds protocol limits")
			}
		}
		d.SharedEdits.Records[key] = r
		return true, nil
	}, s.applySharedCandidate)
}
func (s *Store) applySharedCandidate(d *historySnapshot) { s.SharedEdits = d.SharedEdits }
func editRequest(key string, r domain.SharedEditRecord, id string, t domain.EditTarget) domain.EditRequest {
	return domain.EditRequest{Kind: "author-edit", Version: 1, Operation: r.Operation, Sender: r.Original.Author, Recipient: id, Pairing: t.Pairing, Original: key, Revision: r.Revision, Hash: r.Hash, Body: r.Body, GroupRevision: r.GroupRevision}
}
func (s *Store) PendingSharedEdits() []domain.EditRequest {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var pending []domain.EditRequest
	for key, r := range s.SharedEdits.Records {
		if r.Invalidated || r.Original == nil || r.Original.Author != s.Clear.Owner {
			continue
		}
		for id, t := range r.Targets {
			if t.State == "pending" || t.State == "not-confirmed" {
				pending = append(pending, editRequest(key, r, id, t))
			}
		}
	}
	return pending
}
