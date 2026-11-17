package storage

import "github.com/yourname/messenger-backend/internal/domain"

// Publish consent only after the same checked transaction as membership
// changes. Preserve existing history, outbox and local edits on failure.
func (s *Store) PutSecureGroup(record domain.GroupRecord) error {
	return s.CommitGroupState(record, nil)
}
