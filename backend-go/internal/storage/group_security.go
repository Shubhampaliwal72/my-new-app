package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

// Preserve historical messages/local edits when explicitly securing an old
// group. The caller verifies signatures and obtains local consent first.
func (s *Store) PutSecureGroup(record domain.GroupRecord) error {
	s.Mu.Lock()
	if s.Groups == nil {
		s.Groups = make(map[string]domain.GroupRecord)
	}
	old, exists := s.Groups[record.Group.ID]
	if exists {
		record.Messages = old.Messages
		record.Outbox = old.Outbox
	}
	if record.Outbox == nil {
		record.Outbox = make(map[string]*domain.MessagePayload)
	}
	s.Groups[record.Group.ID] = domain.CopyGroupRecord(record)
	s.Mu.Unlock()
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		s.Mu.Lock()
		if exists {
			s.Groups[record.Group.ID] = old
		} else {
			delete(s.Groups, record.Group.ID)
		}
		s.Mu.Unlock()
		return fmt.Errorf("could not save secure group consent")
	}
	return nil
}
