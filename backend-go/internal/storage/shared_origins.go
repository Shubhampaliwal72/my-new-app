package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) captureSharedOriginalLocked(peer string, o *domain.EditOriginal) {
	if o == nil {
		return
	}
	if s.SharedEdits == nil {
		s.SharedEdits = domain.CopySharedEdits(nil)
	}
	key := domain.EditFingerprint(*o)
	if o.Group != nil {
		s.SharedEdits.Groups[o.GroupEvidence] = domain.CopyGroup(*o.Group)
	}
	if _, exists := s.SharedEdits.Records[key]; exists {
		return
	}
	s.SharedEdits.Records[key] = domain.SharedEditRecord{Original: domain.CopyEditOriginal(o), Peer: peer, Revision: "0"}
}
func invalidateSharedOriginal(state *domain.SharedEditState, o *domain.EditOriginal) {
	if state == nil || o == nil {
		return
	}
	key := domain.EditFingerprint(*o)
	r := state.Records[key]
	// Retain a hash-only occurrence tombstone; do not retain cleared text.
	state.Records[key] = domain.SharedEditRecord{Peer: r.Peer, Revision: r.Revision, Invalidated: true}
}
func snapshotEditOriginal(d *historySnapshot, key string) (*domain.EditOriginal, bool) {
	o, ok := snapshotEditOriginals(d)[key]
	return o, ok
}
func snapshotEditOriginals(d *historySnapshot) map[string]*domain.EditOriginal {
	index := map[string]*domain.EditOriginal{}
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil && m.EditProvenance != nil {
				o := m.EditProvenance
				if o.Scope == "direct" && m.FileAttachment == nil && m.Type == "text" && m.ID == o.ID && m.Body == o.Body && m.Timestamp == o.Timestamp && m.ReplyToMessageID == o.Reply && domain.ValidEditOrigin(m.EditOrigin) && m.EditOrigin.Nonce == o.Nonce && m.DeviceID == o.Author {
					index[domain.EditFingerprint(*o)] = o
				}
			}
		}
	}
	for _, g := range d.Groups {
		if g.Hidden {
			continue
		}
		for _, m := range g.Messages {
			if m.EditProvenance != nil {
				o := m.EditProvenance
				if o.Scope == "group" && o.Group != nil && o.Group.ID == g.Group.ID && m.FileAttachment == nil && m.ID == o.ID && m.Body == o.Body && m.Timestamp == o.Timestamp && m.ReplyToMessageID == o.Reply && domain.ValidEditOrigin(m.EditOrigin) && m.EditOrigin.Nonce == o.Nonce {
					index[domain.EditFingerprint(*o)] = o
				}
			}
		}
	}
	return index
}
func invalidateMissingShared(d *historySnapshot) {
	index := snapshotEditOriginals(d)
	for key, r := range d.SharedEdits.Records {
		if !r.Invalidated {
			if _, ok := index[key]; !ok {
				invalidateSharedOriginal(d.SharedEdits, r.Original)
			}
		}
	}
}
func validateSharedState(d *historySnapshot) error {
	if d.SharedEdits == nil || d.SharedEdits.Version != 1 || d.SharedEdits.Records == nil {
		return fmt.Errorf("shared edit state invalid; preserve history for recovery")
	}
	active := 0
	for key, g := range d.SharedEdits.Groups {
		if key != domain.GroupEvidenceKey(g) || domain.VerifyGroupEvidence(g) != nil {
			return fmt.Errorf("invalid original group evidence")
		}
	}
	index := snapshotEditOriginals(d)
	for key, r := range d.SharedEdits.Records {
		n, err := domain.EditRevision(r.Revision)
		if !domain.ClearHex(key, 32) || err != nil {
			return fmt.Errorf("invalid shared original/revision")
		}
		if r.Invalidated {
			if r.Original != nil || r.Operation != "" || r.Body != "" || len(r.Targets) != 0 {
				return fmt.Errorf("invalid canceled edit")
			}
			continue
		}
		o, found := index[key]
		if !found || r.Original == nil || domain.EditFingerprint(*r.Original) != key || domain.EditFingerprint(*o) != key || !domain.ClearDevice(o.Author) || !domain.ClearHex(o.Nonce, 16) || o.ID == "" || len(o.ID) > 200 || o.Timestamp <= 0 || !domain.ValidEditText(o.Body) {
			return fmt.Errorf("unverifiable shared original")
		}
		if o.Scope == "direct" {
			if !domain.ClearDevice(o.Recipient) || o.Group != nil || o.Recipient == o.Author {
				return fmt.Errorf("invalid direct edit scope")
			}
		} else if o.Scope != "group" || o.Group == nil || o.Group.SecurityVersion != 1 || o.Group.Revision < 1 {
			return fmt.Errorf("invalid group edit scope")
		}
		if o.Group != nil {
			if _, ok := d.SharedEdits.Groups[o.GroupEvidence]; !ok || domain.GroupEvidenceKey(*o.Group) != o.GroupEvidence {
				return fmt.Errorf("unbound original group evidence")
			}
		}
		if n == 0 && (r.Body != "" || r.Hash != "" || r.Operation != "" || r.EditedAt != 0 || len(r.Targets) != 0) {
			return fmt.Errorf("invalid initial edit state")
		}
		if n > 0 {
			if !domain.ClearHex(r.Operation, 16) || r.Hash != domain.EditHash(key, r.Revision, r.Body) || !domain.ValidEditText(r.Body) || r.EditedAt <= 0 {
				return fmt.Errorf("invalid shared revision")
			}
		}
		pending := false
		if len(r.Targets) > 31 {
			return fmt.Errorf("edit audience too large")
		}
		for id, target := range r.Targets {
			if !domain.ClearDevice(id) || !domain.ClearHex(target.Pairing, 32) || target.Peer == "" || len(target.Peer) > 256 {
				return fmt.Errorf("invalid edit target")
			}
			switch target.State {
			case "pending", "not-confirmed", "paused":
				pending = true
			case "confirmed":
			default:
				return fmt.Errorf("invalid edit status")
			}
		}
		if pending {
			active++
		}
	}
	if active > domain.EditJobLimit {
		return fmt.Errorf("edit capacity exceeded")
	}
	return nil
}
