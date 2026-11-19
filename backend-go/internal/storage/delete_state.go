package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) initializeDeletes(d *historySnapshot, version int, raw []byte) error {
	if version < 6 {
		// Older formats did not authenticate this local-only metadata.
		for _, list := range d.Messages {
			for _, m := range list {
				if m != nil {
					m.DeleteProvenance = nil
					m.WithdrawalKey = ""
				}
			}
		}
		for i := range d.Groups {
			for j := range d.Groups[i].Messages {
				m := &d.Groups[i].Messages[j]
				m.DeleteProvenance = nil
				m.WithdrawalKey = ""
			}
		}
		d.SharedDeletes = domain.CopySharedDeletes(nil)
	}
	if e := hydrateDeleteEvidence(d); e != nil {
		return e
	}
	if e := validateDeleteState(d); e != nil {
		return e
	}
	if version < 6 {
		if e := preserveExactClearBackup(s.DataFile+".before-shared-deletes-v6.bak", raw); e != nil {
			return e
		}
		d.SchemaVersion = 6
		return s.writeSnapshot(d)
	}
	return nil
}
func hydrateDeleteEvidence(d *historySnapshot) error {
	bind := func(o *domain.EditOriginal) error {
		if o.Scope != "group" {
			return nil
		}
		g, ok := d.SharedEdits.Groups[o.GroupEvidence]
		if !ok {
			return fmt.Errorf("missing deletion group evidence")
		}
		copy := domain.CopyGroup(g)
		o.Group = &copy
		return nil
	}
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil && m.DeleteProvenance != nil {
				if e := bind(&m.DeleteProvenance.Original); e != nil {
					return e
				}
			}
		}
	}
	for i := range d.Groups {
		for j := range d.Groups[i].Messages {
			if o := d.Groups[i].Messages[j].DeleteProvenance; o != nil {
				if e := bind(&o.Original); e != nil {
					return e
				}
			}
		}
	}
	if d.SharedDeletes == nil {
		return fmt.Errorf("missing withdrawal ledger; preserve history")
	}
	for k, r := range d.SharedDeletes.Records {
		o := r.Proof.ScopeOriginal()
		if e := bind(o); e != nil {
			return e
		}
		r.Proof.Group = o.Group
		d.SharedDeletes.Records[k] = r
	}
	return nil
}
func validDeleteProof(p domain.DeleteProof) bool {
	if p.ID == "" || len(p.ID) > 200 || !domain.ClearHex(p.Nonce, 16) || !domain.ClearDevice(p.Author) {
		return false
	}
	if p.Scope == "direct" {
		return domain.ClearDevice(p.Recipient) && p.Recipient != p.Author && p.Group == nil && p.GroupEvidence == ""
	}
	return p.Scope == "group" && p.Group != nil && domain.GroupEvidenceKey(*p.Group) == p.GroupEvidence && domain.VerifyGroupEvidence(*p.Group) == nil
}
func validateDeleteState(d *historySnapshot) error {
	if d.SharedDeletes == nil || d.SharedDeletes.Version != 1 || d.SharedDeletes.Records == nil {
		return fmt.Errorf("invalid withdrawal ledger; preserve history")
	}
	active := 0
	operations, attempts := map[string]bool{}, map[string]bool{}
	for key, r := range d.SharedDeletes.Records {
		if !domain.ClearHex(key, 32) || !validDeleteProof(r.Proof) || !domain.ClearHex(r.Operation, 16) || r.DeletedAt <= 0 || r.Peer == "" || len(r.Peer) > 256 || len(r.Attempts) > 64 {
			return fmt.Errorf("invalid withdrawal record")
		}
		if operations[r.Operation] || r.Proof.Scope == "group" && r.Peer != "group:"+r.Proof.Group.ID {
			return fmt.Errorf("conflicting withdrawal operation or scope")
		}
		operations[r.Operation] = true
		seen := map[string]bool{}
		for _, a := range r.Attempts {
			if !domain.ClearHex(a.ID, 16) || seen[a.ID] || attempts[a.ID] || len(a.Targets) < 1 || len(a.Targets) > 31 {
				return fmt.Errorf("invalid withdrawal attempt")
			}
			seen[a.ID] = true
			attempts[a.ID] = true
			for id, t := range a.Targets {
				req := deleteRequest(key, r, a, id, t)
				if req.Validate() != nil || t.Peer == "" || len(t.Peer) > 256 {
					return fmt.Errorf("invalid withdrawal target")
				}
				if t.State != "pending" && t.State != "not-confirmed" && t.State != "paused" && t.State != "confirmed" {
					return fmt.Errorf("invalid withdrawal outcome")
				}
			}
		}
		if deleteActive(r) {
			active++
		}
	}
	if active > domain.DeleteJobLimit {
		return fmt.Errorf("withdrawal capacity exceeded")
	}
	check := func(key string, p domain.DeleteProof, rowPeer, author, recipient, body string, file *domain.FileAttachment, edit *domain.EditOriginal, attachment *domain.DeleteOriginal) error {
		if key == "" {
			return nil
		}
		r, ok := d.SharedDeletes.Records[key]
		if !ok || r.Peer != rowPeer || r.Proof.Scope != p.Scope || r.Proof.ID != p.ID || r.Proof.Nonce != p.Nonce || r.Proof.Author != author || p.Scope == "direct" && r.Proof.Recipient != recipient || body != "" || file != nil || edit != nil || attachment != nil {
			return fmt.Errorf("invalid terminal message")
		}
		return nil
	}
	for peer, list := range d.Messages {
		for _, m := range list {
			if m == nil {
				continue
			}
			p := domain.DeleteProof{Scope: "direct", ID: m.ID, Nonce: messageNonce(m.EditOrigin, m.DeleteOrigin)}
			if e := check(m.WithdrawalKey, p, peer, m.DeviceID, m.TargetDeviceID, m.Body, m.FileAttachment, m.EditProvenance, m.DeleteProvenance); e != nil {
				return e
			}
		}
	}
	for _, g := range d.Groups {
		for _, m := range g.Messages {
			p := domain.DeleteProof{Scope: "group", ID: m.ID, Nonce: messageNonce(m.EditOrigin, m.DeleteOrigin)}
			if e := check(m.WithdrawalKey, p, "group:"+g.Group.ID, m.SenderID, "", m.Body, m.FileAttachment, m.EditProvenance, m.DeleteProvenance); e != nil {
				return e
			}
		}
	}
	return nil
}
func deleteActive(r domain.DeleteRecord) bool {
	if len(r.Attempts) == 0 {
		return false
	}
	for _, t := range r.Attempts[len(r.Attempts)-1].Targets {
		if t.State != "confirmed" {
			return true
		}
	}
	return false
}
func messageNonce(edit, attachment *domain.EditOrigin) string {
	if attachment != nil {
		return attachment.Nonce
	}
	if edit != nil {
		return edit.Nonce
	}
	return ""
}
func (s *Store) captureDeleteEvidenceLocked(o *domain.DeleteOriginal) {
	if o != nil && o.Original.Group != nil {
		s.SharedEdits.Groups[o.Original.GroupEvidence] = domain.CopyGroup(*o.Original.Group)
	}
}
func directDeleteKey(m *domain.MessagePayload) string {
	if m.DeleteProvenance != nil {
		return domain.DeleteFingerprint(*m.DeleteProvenance)
	}
	if m.EditProvenance != nil {
		return domain.EditFingerprint(*m.EditProvenance)
	}
	return ""
}
func groupDeleteKey(m domain.GroupMessage) string {
	if m.DeleteProvenance != nil {
		return domain.DeleteFingerprint(*m.DeleteProvenance)
	}
	if m.EditProvenance != nil {
		return domain.EditFingerprint(*m.EditProvenance)
	}
	return ""
}
func (s *Store) withdrawnDirectLocked(m *domain.MessagePayload) bool {
	if s.SharedDeletes == nil {
		return false
	}
	_, ok := s.SharedDeletes.Records[directDeleteKey(m)]
	return ok
}
func (s *Store) withdrawnGroupLocked(m domain.GroupMessage) bool {
	if s.SharedDeletes == nil {
		return false
	}
	_, ok := s.SharedDeletes.Records[groupDeleteKey(m)]
	return ok
}
