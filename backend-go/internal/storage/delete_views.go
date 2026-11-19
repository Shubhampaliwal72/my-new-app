package storage

import "github.com/yourname/messenger-backend/internal/domain"

func (s *Store) SharedDeleteEvidence(key string) (domain.DeleteEvidence, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	d := s.deleteSnapshotLocked()
	if r, ok := s.SharedDeletes.Records[key]; ok {
		e, err := deleteEvidence(d, r.Peer, r.Proof.ID, key)
		return copyDeleteEvidence(e), err == nil
	}
	for peer, list := range s.Messages {
		for _, m := range list {
			if directDeleteKey(m) == key {
				e, err := deleteEvidence(d, peer, m.ID, key)
				return copyDeleteEvidence(e), err == nil
			}
		}
	}
	for _, g := range s.Groups {
		for _, m := range g.Messages {
			if groupDeleteKey(m) == key {
				e, err := deleteEvidence(d, "group:"+g.Group.ID, m.ID, key)
				return copyDeleteEvidence(e), err == nil
			}
		}
	}
	return domain.DeleteEvidence{}, false
}
func copyDeleteEvidence(e domain.DeleteEvidence) domain.DeleteEvidence {
	if e.Proof.Group != nil {
		g := domain.CopyGroup(*e.Proof.Group)
		e.Proof.Group = &g
	}
	e.Current = domain.CopyGroup(e.Current)
	return e
}
func (s *Store) deletionViewLocked(key string, p domain.DeleteProof, outgoing, eligible bool, deliveries map[string]string) *domain.SharedDeleteView {
	if key == "" {
		return nil
	}
	v := &domain.SharedDeleteView{Original: key, Eligible: outgoing && eligible && p.Author == s.Clear.Owner, State: "original"}
	r, terminal := s.SharedDeletes.Records[key]
	if terminal {
		v.Terminal = true
		v.Eligible = false
		v.State = "received"
		p = r.Proof
	}
	if p.Group != nil {
		g, ok := s.Groups[p.Group.ID]
		if !ok || domain.GroupState(g) != "active" || g.Group.OwnerDeviceID != p.Group.OwnerDeviceID || !sameEditMember(*p.Group, g.Group, p.Author) {
			v.Eligible = false
		}
		for _, m := range p.Group.Members {
			if m.DeviceID == p.Author {
				continue
			}
			if !sameEditMember(*p.Group, g.Group, m.DeviceID) {
				v.Excluded++
			}
			if !terminal && deliveries[m.ID] != "DELIVERED" && deliveries[m.ID] != "READ" {
				v.Eligible = false
			}
		}
		if v.Excluded == len(p.Group.Members)-1 {
			v.Eligible = false
		}
	}
	if terminal && len(r.Attempts) > 0 {
		a := r.Attempts[len(r.Attempts)-1]
		v.Intended = len(a.Targets)
		v.State = "pending"
		for _, t := range a.Targets {
			if t.State == "confirmed" {
				v.Confirmed++
			}
			if t.State == "paused" {
				v.State = "paused"
				if deleteOutcomeRank(t.Result) > deleteOutcomeRank(v.Outcome) {
					v.Outcome = t.Result
				}
			} else if t.State == "not-confirmed" && v.State != "paused" {
				v.State = "not-confirmed"
				if deleteOutcomeRank(t.Result) > deleteOutcomeRank(v.Outcome) {
					v.Outcome = t.Result
				}
			}
		}
		if v.Confirmed == v.Intended {
			v.State = "confirmed"
		}
	}
	return v
}
func deleteOutcomeRank(value string) int {
	switch value {
	case "unsupported":
		return 4
	case "approval-changed":
		return 3
	case "scope-changed":
		return 2
	case "not-confirmed":
		return 1
	default:
		return 0
	}
}
func (s *Store) directDeleteViewLocked(m *domain.MessagePayload) *domain.SharedDeleteView {
	key := directDeleteKey(m)
	p := domain.DeleteProof{}
	if m.EditProvenance != nil {
		p = domain.OriginalDeleteProof(*m.EditProvenance)
	} else if m.DeleteProvenance != nil {
		p = domain.OriginalDeleteProof(m.DeleteProvenance.Original)
	}
	if m.WithdrawalKey != "" {
		key = m.WithdrawalKey
	}
	return s.deletionViewLocked(key, p, m.Outgoing, m.Status == "DELIVERED" || m.Status == "READ", nil)
}
func (s *Store) groupDeleteViewLocked(m domain.GroupMessage) *domain.SharedDeleteView {
	key := groupDeleteKey(m)
	p := domain.DeleteProof{}
	if m.EditProvenance != nil {
		p = domain.OriginalDeleteProof(*m.EditProvenance)
	} else if m.DeleteProvenance != nil {
		p = domain.OriginalDeleteProof(m.DeleteProvenance.Original)
	}
	if m.WithdrawalKey != "" {
		key = m.WithdrawalKey
	}
	return s.deletionViewLocked(key, p, m.Outgoing, m.Status == "DELIVERED" || m.Status == "READ", m.Deliveries)
}
func (s *Store) SharedDeletionStatuses(peer string) []domain.SharedDeleteStatus {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	list := []domain.SharedDeleteStatus{}
	for key, r := range s.SharedDeletes.Records {
		if r.Peer == peer && r.Proof.Author == s.Clear.Owner {
			v := s.deletionViewLocked(key, r.Proof, true, false, nil)
			list = append(list, domain.SharedDeleteStatus{Original: key, MessageID: r.Proof.ID, PeerID: peer, View: *v})
		}
	}
	return list
}
