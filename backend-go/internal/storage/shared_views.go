package storage

import "github.com/yourname/messenger-backend/internal/domain"

// Caller holds Mu. Shared text never changes the immutable ordinary message.
func (s *Store) sharedViewLocked(o *domain.EditOriginal, outgoing, eligible bool, deliveries map[string]string) *domain.SharedEditView {
	if o == nil || s.SharedEdits == nil {
		return nil
	}
	r, ok := s.SharedEdits.Records[domain.EditFingerprint(*o)]
	if !ok || r.Invalidated {
		return nil
	}
	v := &domain.SharedEditView{Original: domain.EditFingerprint(*o), Revision: r.Revision, Body: o.Body, State: "original", EditedAt: r.EditedAt, Intended: len(r.Targets)}
	if r.Revision != "0" {
		v.Body = r.Body
		v.State = "received"
	}
	v.Eligible = outgoing && eligible && s.Clear.Owner == o.Author
	if o.Scope == "group" {
		g, found := s.Groups[o.Group.ID]
		if !found || g.Hidden || domain.GroupState(g) != "active" || g.Group.OwnerDeviceID != o.Group.OwnerDeviceID {
			v.Eligible = false
		} else {
			if !sameEditMember(*o.Group, g.Group, o.Author) {
				v.Eligible = false
			}
			for _, old := range o.Group.Members {
				if old.DeviceID != o.Author && !sameEditMember(*o.Group, g.Group, old.DeviceID) {
					v.Excluded++
				}
			}
			if len(o.Group.Members)-1 == v.Excluded {
				v.Eligible = false
			}
			for _, old := range o.Group.Members {
				if old.DeviceID != o.Author && deliveries[old.ID] != "DELIVERED" && deliveries[old.ID] != "READ" {
					v.Eligible = false
				}
			}
		}
	}
	if outgoing && r.Revision != "0" {
		v.State = "pending"
		for _, t := range r.Targets {
			if t.State == "confirmed" {
				v.Confirmed++
			}
			if t.State == "paused" {
				v.State = "paused"
			} else if t.State == "not-confirmed" && v.State != "paused" {
				v.State = "not-confirmed"
			}
		}
		if v.Intended > 0 && v.Intended == v.Confirmed {
			v.State = "confirmed"
		}
	}
	return v
}

func (s *Store) directSharedViewLocked(peer string, m *domain.MessagePayload) *domain.SharedEditView {
	eligible := m.FileAttachment == nil && m.Type == "text" && (m.Status == "DELIVERED" || m.Status == "READ") && m.EditProvenance != nil
	if eligible {
		eligible = m.DeviceID == m.EditProvenance.Author && m.TargetDeviceID == m.EditProvenance.Recipient
	}
	return s.sharedViewLocked(m.EditProvenance, m.Outgoing, eligible, nil)
}
func (s *Store) groupSharedViewLocked(m domain.GroupMessage) *domain.SharedEditView {
	return s.sharedViewLocked(m.EditProvenance, m.Outgoing, m.FileAttachment == nil && (m.Status == "DELIVERED" || m.Status == "READ"), m.Deliveries)
}

func (s *Store) CheckSharedEdit(req domain.EditRequest) error {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	r, ok := s.SharedEdits.Records[req.Original]
	if !ok || r.Invalidated || r.Original == nil || r.Operation != req.Operation || r.Hash != req.Hash || r.Revision != req.Revision {
		return errSharedScope()
	}
	d := &historySnapshot{Messages: s.Messages}
	for _, g := range s.Groups {
		d.Groups = append(d.Groups, g)
	}
	if _, exists := snapshotEditOriginal(d, req.Original); !exists {
		return errSharedScope()
	}
	return editScope(d, r.Original, req.Sender, req.Recipient, req.GroupRevision)
}

func (s *Store) SharedEditEvidence(key string) (*domain.EditOriginal, domain.Group, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	r, ok := s.SharedEdits.Records[key]
	if !ok || r.Invalidated || r.Original == nil {
		return nil, domain.Group{}, false
	}
	if r.Original.Group == nil {
		return domain.CopyEditOriginal(r.Original), domain.Group{}, true
	}
	g, exists := s.Groups[r.Original.Group.ID]
	return domain.CopyEditOriginal(r.Original), domain.CopyGroup(g.Group), exists
}
