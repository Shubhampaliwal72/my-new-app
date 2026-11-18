package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

// Rehydrate references only from retained, cryptographically verified snapshots.
// Snapshots are stored once per digest, rather than once per message/recipient.
func hydrateSharedEvidence(d *historySnapshot) error {
	if d.SharedEdits == nil || d.SharedEdits.Groups == nil {
		return fmt.Errorf("missing shared group evidence")
	}
	for key, g := range d.SharedEdits.Groups {
		if key != domain.GroupEvidenceKey(g) || domain.VerifyGroupEvidence(g) != nil {
			return fmt.Errorf("invalid retained group evidence")
		}
	}
	bind := func(o *domain.EditOriginal) error {
		if o == nil || o.Scope != "group" {
			return nil
		}
		g, ok := d.SharedEdits.Groups[o.GroupEvidence]
		if !ok {
			return fmt.Errorf("missing original signed group snapshot")
		}
		copy := domain.CopyGroup(g)
		o.Group = &copy
		return nil
	}
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil {
				if e := bind(m.EditProvenance); e != nil {
					return e
				}
			}
		}
	}
	for i := range d.Groups {
		for j := range d.Groups[i].Messages {
			if e := bind(d.Groups[i].Messages[j].EditProvenance); e != nil {
				return e
			}
		}
	}
	for key, r := range d.SharedEdits.Records {
		if e := bind(r.Original); e != nil {
			return e
		}
		d.SharedEdits.Records[key] = r
	}
	return nil
}
