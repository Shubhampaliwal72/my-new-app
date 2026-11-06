package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

// Keep history and the latest delivery state while atomically committing a
// membership revision and its durable notifications before acknowledging it.
func (s *Store) CommitGroupState(record domain.GroupRecord, controls []*domain.MessagePayload) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("group persistence unavailable")
	}
	s.LocalActionsMu.Lock()
	defer s.LocalActionsMu.Unlock()
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.Mu.Lock()
	old, exists := s.Groups[record.Group.ID]
	key := "group:" + record.Group.ID
	oldEdits, hadEdits := s.LocalEdits[key]
	oldDeleted, hadDeleted := s.DeletedMessages[key]
	if exists {
		copy := domain.CopyGroupRecord(old)
		record.Messages, record.Outbox = copy.Messages, copy.Outbox
	}
	if record.Outbox == nil {
		record.Outbox = make(map[string]*domain.MessagePayload)
	}
	for id, wire := range record.Outbox {
		e := wire.GroupEnvelope
		if e == nil {
			continue
		}
		if e.Kind == "invite" && e.Revision != record.Group.Revision || e.Kind == "update" && e.Revision < record.Group.Revision || e.Kind == "leave" && !domain.GroupHasMember(record.Group, record.SelfID) {
			delete(record.Outbox, id)
			continue
		}
		if e.Kind == "message" && domain.IsPending(wire.Status) && (domain.GroupState(record) != "active" || e.Revision != record.Group.Revision || !domain.GroupHasMember(record.Group, e.RecipientID)) {
			wire.Status, wire.ErrorMessage = "FAILED", "Group membership changed before delivery. Review the group before retrying."
			for i := range record.Messages {
				if e.Message != nil && record.Messages[i].ID == e.Message.ID {
					message := domain.CopyGroupMessage(record.Messages[i])
					message.Deliveries[e.RecipientID] = "FAILED"
					message.Status = "FAILED"
					record.Messages[i] = message
				}
			}
		}
	}
	for _, wire := range controls {
		record.Outbox[wire.ID] = domain.CopyGroupPayload(wire)
	}
	if record.Hidden {
		record.Messages = []domain.GroupMessage{}
		for id, wire := range record.Outbox {
			if !domain.DurableGroupControl(wire) {
				delete(record.Outbox, id)
			}
		}
		delete(s.LocalEdits, key)
		delete(s.DeletedMessages, key)
	}
	if s.Groups == nil {
		s.Groups = make(map[string]domain.GroupRecord)
	}
	s.Groups[record.Group.ID] = domain.CopyGroupRecord(record)
	s.Mu.Unlock()
	if err := s.PersistenceWriter.flushAtomicLocked(); err != nil {
		s.Mu.Lock()
		if exists {
			s.Groups[record.Group.ID] = old
		} else {
			delete(s.Groups, record.Group.ID)
		}
		if hadEdits {
			s.LocalEdits[key] = oldEdits
		}
		if hadDeleted {
			s.DeletedMessages[key] = oldDeleted
		}
		s.Mu.Unlock()
		return fmt.Errorf("could not save the group change; try again")
	}
	return nil
}
