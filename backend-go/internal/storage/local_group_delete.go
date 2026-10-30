package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
	"time"
)

func (s *Store) DeleteLocalGroupMessage(id, messageID string) error {
	if s.PersistenceWriter == nil {
		return fmt.Errorf("local history storage unavailable")
	}
	s.LocalActionsMu.Lock()
	defer s.LocalActionsMu.Unlock()
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.Mu.Lock()
	record, ok := s.Groups[id]
	if !ok {
		s.Mu.Unlock()
		return fmt.Errorf("group not found")
	}
	key := "group:" + id
	if s.DeletedMessages[key][messageID] > 0 {
		s.Mu.Unlock()
		return nil
	}
	index := -1
	var removed domain.GroupMessage
	for i, message := range record.Messages {
		if message.ID == messageID {
			index = i
			removed = domain.CopyGroupMessage(message)
			break
		}
	}
	if index < 0 {
		s.Mu.Unlock()
		return fmt.Errorf("message not found in this group")
	}
	// Leave delivery envelopes alone: deleting a local copy is not a remote recall.
	record.Messages = append(record.Messages[:index:index], record.Messages[index+1:]...)
	s.Groups[id] = record
	if s.DeletedMessages == nil {
		s.DeletedMessages = make(map[string]map[string]int64)
	}
	if s.DeletedMessages[key] == nil {
		s.DeletedMessages[key] = make(map[string]int64)
	}
	s.DeletedMessages[key][messageID] = time.Now().UnixMilli()
	previousEdit, hadEdit := s.LocalEdits[key][messageID]
	delete(s.LocalEdits[key], messageID)
	s.Mu.Unlock()
	if err := s.PersistenceWriter.flushAtomicLocked(); err != nil {
		s.Mu.Lock()
		current := s.Groups[id]
		current.Messages = append(current.Messages, removed)
		sort.SliceStable(current.Messages, func(i, j int) bool { return current.Messages[i].Timestamp < current.Messages[j].Timestamp })
		s.Groups[id] = current
		delete(s.DeletedMessages[key], messageID)
		if hadEdit {
			s.LocalEdits[key][messageID] = previousEdit
		}
		s.Mu.Unlock()
		return fmt.Errorf("could not remove the local copy; your history was kept")
	}
	return nil
}
