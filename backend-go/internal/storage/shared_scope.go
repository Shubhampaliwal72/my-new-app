package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func editMember(g domain.Group, id string) (domain.GroupMember, bool) {
	for _, m := range g.Members {
		if m.DeviceID == id {
			return m, true
		}
	}
	return domain.GroupMember{}, false
}
func editGroup(d *historySnapshot, o *domain.EditOriginal) (domain.GroupRecord, error) {
	if o.Group == nil {
		return domain.GroupRecord{}, fmt.Errorf("group evidence unavailable")
	}
	for _, g := range d.Groups {
		if g.Group.ID != o.Group.ID {
			continue
		}
		if g.Hidden || domain.GroupState(g) != "active" || g.Group.SecurityVersion != 1 || g.Group.OwnerDeviceID != o.Group.OwnerDeviceID || g.Group.Revision < o.Group.Revision {
			return g, fmt.Errorf("group scope changed")
		}
		return g, nil
	}
	return domain.GroupRecord{}, fmt.Errorf("group unavailable")
}
func sameEditMember(original, current domain.Group, id string) bool {
	a, ok := editMember(original, id)
	b, present := editMember(current, id)
	return ok && present && a.ID == b.ID && a.JoinedRevision == b.JoinedRevision
}
func editScope(d *historySnapshot, o *domain.EditOriginal, owner, remote string, revision uint64) error {
	if o.Scope == "direct" {
		if revision != 0 || owner != o.Author && owner != o.Recipient || remote != o.Author && remote != o.Recipient || owner == remote {
			return fmt.Errorf("direct scope changed")
		}
		return nil
	}
	g, e := editGroup(d, o)
	if e != nil {
		return e
	}
	if revision != g.Group.Revision || !sameEditMember(*o.Group, g.Group, owner) || !sameEditMember(*o.Group, g.Group, remote) || !sameEditMember(*o.Group, g.Group, o.Author) {
		return fmt.Errorf("group membership changed")
	}
	return nil
}
func originalInScope(d *historySnapshot, peer, id string) (*domain.EditOriginal, bool) {
	if strings.HasPrefix(peer, "group:") {
		for _, g := range d.Groups {
			if "group:"+g.Group.ID == peer && !g.Hidden {
				for _, m := range g.Messages {
					if m.ID == id {
						return m.EditProvenance, m.Outgoing && m.FileAttachment == nil && (m.Status == "DELIVERED" || m.Status == "READ")
					}
				}
			}
		}
	} else {
		for _, m := range d.Messages[peer] {
			if m.ID == id {
				return m.EditProvenance, m.Outgoing && m.FileAttachment == nil && m.Type == "text" && (m.Status == "DELIVERED" || m.Status == "READ") && m.EditProvenance != nil && m.DeviceID == m.EditProvenance.Author && m.TargetDeviceID == m.EditProvenance.Recipient
			}
		}
	}
	return nil, false
}

func errSharedScope() error { return fmt.Errorf("shared edit scope changed") }
func (s *Store) SharedOriginal(peer, id string) (*domain.EditOriginal, error) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	d := &historySnapshot{Messages: s.Messages}
	for _, g := range s.Groups {
		d.Groups = append(d.Groups, g)
	}
	o, eligible := originalInScope(d, peer, id)
	if !eligible || o == nil {
		return nil, fmt.Errorf("only new, delivered author text supports shared edits")
	}
	r, found := s.SharedEdits.Records[domain.EditFingerprint(*o)]
	if !found || r.Invalidated {
		return nil, fmt.Errorf("original edit scope unavailable")
	}
	return domain.CopyEditOriginal(o), nil
}
