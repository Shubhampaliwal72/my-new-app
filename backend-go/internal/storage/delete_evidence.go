package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

// Use retained authenticated provenance, never current display text or addresses.
func deleteEvidence(d *historySnapshot, peer, id, key string) (domain.DeleteEvidence, error) {
	if key != "" {
		if r, ok := d.SharedDeletes.Records[key]; ok && r.Peer == peer && r.Proof.ID == id {
			e := domain.DeleteEvidence{Proof: r.Proof, Original: key, Peer: peer, Revision: r.Operation, Terminal: true, Eligible: true, Preview: "Message already removed"}
			return completeDeleteEvidence(d, e)
		}
	}
	var o *domain.EditOriginal
	var original, preview string
	eligible := false
	if strings.HasPrefix(peer, "group:") {
		for _, g := range d.Groups {
			if "group:"+g.Group.ID != peer || g.Hidden {
				continue
			}
			for _, m := range g.Messages {
				if m.ID != id || m.WithdrawalKey != "" {
					continue
				}
				if m.EditProvenance != nil {
					o = m.EditProvenance
					original = domain.EditFingerprint(*o)
					if _, ok := snapshotEditOriginal(d, original); !ok {
						o = nil
					}
				}
				if p := m.DeleteProvenance; p != nil && validAttachmentOriginal(p, m.FileAttachment, m.DeleteOrigin, m.ID, m.Body, m.Timestamp, m.ReplyToMessageID) && p.Original.Scope == "group" && p.Original.Group != nil && p.Original.Group.ID == g.Group.ID {
					o = &p.Original
					original = domain.DeleteFingerprint(*p)
				}
				eligible = m.Outgoing && (m.Status == "DELIVERED" || m.Status == "READ")
				preview = m.Body
				if preview == "" && m.FileAttachment != nil {
					preview = m.FileAttachment.Name
				}
				if o != nil {
					for _, member := range o.Group.Members {
						if member.DeviceID != o.Author && m.Deliveries[member.ID] != "DELIVERED" && m.Deliveries[member.ID] != "READ" {
							eligible = false
						}
					}
				}
			}
		}
	} else {
		for _, m := range d.Messages[peer] {
			if m.ID != id || m.WithdrawalKey != "" {
				continue
			}
			if m.EditProvenance != nil {
				o = m.EditProvenance
				original = domain.EditFingerprint(*o)
				if _, ok := snapshotEditOriginal(d, original); !ok {
					o = nil
				}
			}
			if p := m.DeleteProvenance; p != nil && validAttachmentOriginal(p, m.FileAttachment, m.DeleteOrigin, m.ID, m.Body, m.Timestamp, m.ReplyToMessageID) && p.Original.Scope == "direct" && p.Original.Author == m.DeviceID && p.Original.Recipient == m.TargetDeviceID {
				o = &p.Original
				original = domain.DeleteFingerprint(*p)
			}
			eligible = m.Outgoing && (m.Status == "DELIVERED" || m.Status == "READ")
			preview = m.Body
			if preview == "" && m.FileAttachment != nil {
				preview = m.FileAttachment.Name
			}
		}
	}
	if o == nil || key != "" && key != original || !validDeleteProof(domain.OriginalDeleteProof(*o)) {
		return domain.DeleteEvidence{}, fmt.Errorf("only retained, verified originals support shared deletion")
	}
	revision := "0"
	if r, ok := d.SharedEdits.Records[original]; ok {
		if r.Invalidated {
			return domain.DeleteEvidence{}, fmt.Errorf("original unavailable")
		}
		revision = r.Revision
		if revision != "0" {
			preview = r.Body
		}
	}
	return completeDeleteEvidence(d, domain.DeleteEvidence{Proof: domain.OriginalDeleteProof(*o), Original: original, Peer: peer, Preview: preview, Revision: revision, Eligible: eligible})
}
func validAttachmentOriginal(p *domain.DeleteOriginal, file *domain.FileAttachment, origin *domain.EditOrigin, id, body string, at int64, reply string) bool {
	o := p.Original
	return file != nil && file.Validate() == nil && *file == p.Attachment && domain.ValidEditOrigin(origin) && origin.Nonce == o.Nonce && o.ID == id && o.Body == body && o.Timestamp == at && at > 0 && o.Reply == reply
}
func completeDeleteEvidence(d *historySnapshot, e domain.DeleteEvidence) (domain.DeleteEvidence, error) {
	if e.Proof.Scope == "group" {
		for _, g := range d.Groups {
			if g.Group.ID == e.Proof.Group.ID {
				e.Current = domain.CopyGroup(g.Group)
			}
		}
	}
	return e, nil
}
func (s *Store) DeleteEvidence(peer, id, key string) (domain.DeleteEvidence, error) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	d := s.deleteSnapshotLocked()
	e, err := deleteEvidence(d, peer, id, key)
	if e.Proof.Group != nil {
		g := domain.CopyGroup(*e.Proof.Group)
		e.Proof.Group = &g
	}
	return e, err
}
func (s *Store) deleteSnapshotLocked() *historySnapshot {
	d := &historySnapshot{Messages: s.Messages, SharedDeletes: s.SharedDeletes, SharedEdits: s.SharedEdits}
	for _, g := range s.Groups {
		d.Groups = append(d.Groups, g)
	}
	return d
}

// Hidden local history does not cancel an already-authorized withdrawal. Active
// membership, owner identity, current revision and original joins still apply.
func deleteScope(d *historySnapshot, p domain.DeleteProof, owner, remote string, revision uint64) error {
	if p.Scope == "direct" {
		return editScope(d, p.ScopeOriginal(), owner, remote, revision)
	}
	for _, g := range d.Groups {
		if p.Group != nil && g.Group.ID == p.Group.ID {
			g.Hidden = false
			copy := &historySnapshot{Groups: []domain.GroupRecord{g}}
			return editScope(copy, p.ScopeOriginal(), owner, remote, revision)
		}
	}
	return fmt.Errorf("group unavailable")
}
