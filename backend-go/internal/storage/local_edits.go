package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
	"unicode/utf8"
)

func (s *Store) conversationKeys(peerID string) []string {
	keys := []string{peerID}
	if peer, ok := s.PeerRegistry.Lookup(peerID); ok {
		keys = append([]string{peer.ID}, peer.Aliases...)
	}
	return keys
}

// Caller holds Mu. Returned values never alias the stored edit.
func (s *Store) localEditLocked(keys []string, id string) *domain.LocalMessageEdit {
	var latest *domain.LocalMessageEdit
	for _, key := range keys {
		if edit, ok := s.LocalEdits[key][id]; ok && (latest == nil || edit.Revision > latest.Revision) {
			copy := edit
			latest = &copy
		}
	}
	return latest
}

func (s *Store) LocalMessageHistory(peer string) []domain.LocalMessageView {
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	return s.localMessageHistory(peer)
}
func (s *Store) localMessageHistory(peer string) []domain.LocalMessageView {
	list, keys := s.LocalHistory(peer), s.conversationKeys(peer)
	var views []domain.LocalMessageView
	s.Mu.RLock()
	for _, message := range list {
		views = append(views, domain.LocalMessageView{MessagePayload: *message, LocalEdit: s.localEditLocked(keys, message.ID), SharedEdit: s.directSharedViewLocked(peer, message), SharedDelete: s.directDeleteViewLocked(message)})
	}
	s.Mu.RUnlock()
	for i := range views {
		views[i].Reactions = s.ReactionViews(peer, views[i].ID)
		_, _, err := s.ReactionEvidence(peer, views[i].ID)
		views[i].ReactionEligible = err == nil
		views[i].SharedPin = s.PinView(peer, views[i].ID)
		views[i].PinEligible = s.PinCanManage(peer, views[i].ID)
	}
	return views
}

func (s *Store) LocalGroupHistory(id string) ([]domain.LocalGroupMessageView, error) {
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	s.Mu.RLock()
	record, ok := s.Groups[id]
	if !ok || record.Hidden {
		s.Mu.RUnlock()
		return nil, fmt.Errorf("group not found")
	}
	views := []domain.LocalGroupMessageView{}
	key := "group:" + id
	for _, message := range record.Messages {
		views = append(views, domain.LocalGroupMessageView{GroupMessage: domain.CopyGroupMessage(message), LocalEdit: s.localEditLocked([]string{key}, message.ID), SharedEdit: s.groupSharedViewLocked(message), SharedDelete: s.groupDeleteViewLocked(message)})
	}
	for messageID, at := range s.DeletedMessages[key] {
		views = append(views, domain.LocalGroupMessageView{GroupMessage: domain.GroupMessage{ID: messageID, GroupID: id, SenderID: record.SelfID, SenderName: "Local", Body: "", Timestamp: at, Outgoing: true, Status: "DELIVERED"}, DeletedAt: at})
	}
	s.Mu.RUnlock()
	for i := range views {
		if views[i].DeletedAt == 0 {
			views[i].Reactions = s.ReactionViews(key, views[i].ID)
			_, _, err := s.ReactionEvidence(key, views[i].ID)
			views[i].ReactionEligible = err == nil
			views[i].SharedPin = s.PinView(key, views[i].ID)
			views[i].PinEligible = s.PinCanManage(key, views[i].ID)
		}
	}
	return views, nil
}

// Caller holds Mu. Only delivered, own text is editable; retries always use raw text.
func (s *Store) editableMessageLocked(keys []string, id string) (string, bool) {
	for _, key := range keys {
		if s.DeletedMessages[key][id] > 0 {
			return "", false
		}
		if strings.HasPrefix(key, "group:") {
			for _, message := range s.Groups[strings.TrimPrefix(key, "group:")].Messages {
				if message.ID == id && message.WithdrawalKey == "" && message.Outgoing && message.FileAttachment == nil && (message.Status == "DELIVERED" || message.Status == "READ") {
					return key, true
				}
			}
		} else {
			for _, message := range s.Messages[key] {
				if message.ID == id && message.WithdrawalKey == "" && message.Outgoing && message.FileAttachment == nil && domain.IsConversationMessage(message) && (message.Status == "DELIVERED" || message.Status == "READ") {
					return key, true
				}
			}
		}
	}
	return "", false
}

func (s *Store) EditLocalMessage(req domain.LocalEditRequest) (domain.LocalMessageEdit, error) {
	if req.PeerID == "" || len(req.PeerID) > 256 || req.MessageID == "" || len(req.MessageID) > 200 || !utf8.ValidString(req.Body) || utf8.RuneCountInString(req.Body) > 20000 || strings.TrimSpace(req.Body) == "" {
		return domain.LocalMessageEdit{}, fmt.Errorf("enter a message between 1 and 20,000 characters")
	}
	if s.PersistenceWriter == nil {
		return domain.LocalMessageEdit{}, fmt.Errorf("local history storage unavailable")
	}
	keys := s.conversationKeys(req.PeerID)
	s.LocalActionsMu.Lock()
	defer s.LocalActionsMu.Unlock()
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.Mu.Lock()
	key, allowed := s.editableMessageLocked(keys, req.MessageID)
	if !allowed {
		s.Mu.Unlock()
		return domain.LocalMessageEdit{}, fmt.Errorf("only your delivered text messages can be edited on this device")
	}
	old := s.localEditLocked(keys, req.MessageID)
	revision := uint64(0)
	if old != nil {
		revision = old.Revision
	}
	if revision != req.ExpectedRevision || revision == ^uint64(0) {
		s.Mu.Unlock()
		return domain.LocalMessageEdit{}, fmt.Errorf("this local copy changed; close the editor and reopen it before saving")
	}
	if s.LocalEdits == nil {
		s.LocalEdits = make(map[string]map[string]domain.LocalMessageEdit)
	}
	if s.LocalEdits[key] == nil {
		s.LocalEdits[key] = make(map[string]domain.LocalMessageEdit)
	}
	previous, existed := s.LocalEdits[key][req.MessageID]
	edit := domain.LocalMessageEdit{Body: req.Body, Revision: revision + 1, EditedAt: time.Now().UnixMilli()}
	s.LocalEdits[key][req.MessageID] = edit
	s.Mu.Unlock()
	if err := s.PersistenceWriter.flushAtomicLocked(); err != nil {
		s.Mu.Lock()
		if existed {
			s.LocalEdits[key][req.MessageID] = previous
		} else {
			delete(s.LocalEdits[key], req.MessageID)
		}
		s.Mu.Unlock()
		return domain.LocalMessageEdit{}, fmt.Errorf("could not save the local edit; your previous copy was kept")
	}
	return edit, nil
}
