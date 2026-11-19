package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (s *Store) DeleteLocalDirectMessage(peer, id string) error {
	_, err := s.deleteDirectMessage(peer, id)
	return err
}
func (s *Store) deleteDirectMessage(peer, id string) (bool, error) {
	keys := s.conversationKeys(peer)
	removed := false
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		for _, key := range keys {
			keep := make([]*domain.MessagePayload, 0, len(d.Messages[key]))
			for _, m := range d.Messages[key] {
				if m.ID == id {
					removed = true
					pruneReactionsForMessage(d, key, id)
					invalidateSharedOriginal(d.SharedEdits, m.EditProvenance)
					if d.DeletedMessages[key] == nil {
						d.DeletedMessages[key] = map[string]int64{}
					}
					d.DeletedMessages[key][id] = time.Now().UnixMilli()
					delete(d.LocalEdits[key], id)
					delete(d.Clear.Instances[key], id)
				} else {
					keep = append(keep, m)
				}
			}
			if len(d.Messages[key]) > 0 {
				d.Messages[key] = keep
			}
		}
		return removed, nil
	}, func(d *historySnapshot) {
		s.Messages = d.Messages
		s.DeletedMessages = d.DeletedMessages
		s.LocalEdits = d.LocalEdits
		s.Clear = d.Clear
	})
	return removed, err
}
