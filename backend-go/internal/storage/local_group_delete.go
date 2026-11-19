package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// Local removal, its private overlay, and shared-edit cancellation commit as one
// candidate. Existing base-delivery envelopes remain: this is not remote recall.
func (s *Store) DeleteLocalGroupMessage(id, messageID string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		key := "group:" + id
		if d.DeletedMessages[key][messageID] > 0 {
			return false, nil
		}
		for i, g := range d.Groups {
			if g.Group.ID != id {
				continue
			}
			found := false
			keep := make([]domain.GroupMessage, 0, len(g.Messages))
			for _, m := range g.Messages {
				if m.ID == messageID {
					found = true
					pruneReactionsForMessage(d, key, messageID)
					invalidateSharedOriginal(d.SharedEdits, m.EditProvenance)
				} else {
					keep = append(keep, m)
				}
			}
			if !found {
				return false, fmt.Errorf("message not found in this group")
			}
			g.Messages = keep
			d.Groups[i] = g
			if d.DeletedMessages[key] == nil {
				d.DeletedMessages[key] = map[string]int64{}
			}
			d.DeletedMessages[key][messageID] = time.Now().UnixMilli()
			delete(d.LocalEdits[key], messageID)
			return true, nil
		}
		return false, fmt.Errorf("group not found")
	}, func(d *historySnapshot) {
		s.Groups = make(map[string]domain.GroupRecord, len(d.Groups))
		for _, g := range d.Groups {
			s.Groups[g.Group.ID] = g
		}
		s.DeletedMessages = d.DeletedMessages
		s.LocalEdits = d.LocalEdits
	})
}
