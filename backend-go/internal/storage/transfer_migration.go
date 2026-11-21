package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) initializeTransfers(d *historySnapshot, version int, original []byte) error {
	changed := false
	if version < 9 {
		if err := preserveExactClearBackup(s.DataFile+".before-resumable-transfers-v9.bak", original); err != nil {
			return fmt.Errorf("preserve transfer migration backup: %w", err)
		}
		d.Transfers = domain.CopyTransfers(nil)
		d.SchemaVersion = 9
		changed = true
	} else if err := d.Transfers.Validate(); err != nil {
		return err
	}
	// Never resume network work as a side effect of opening a profile.
	for id, r := range d.Transfers.Records {
		if r.State == "active" || r.State == "publishing" {
			r.State = "interrupted"
			d.Transfers.Records[id] = r
			changed = true
		}
	}
	if err := d.Transfers.Validate(); err != nil {
		return err
	}
	if changed {
		if err := s.writeSnapshot(d); err != nil {
			return fmt.Errorf("commit transfer history migration or restart state: %w", err)
		}
	}
	return nil
}
