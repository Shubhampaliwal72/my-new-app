package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"hash/fnv"
	"sort"
	"strings"
	"unicode"
)

func searchTerms(text string) []string {
	return strings.FieldsFunc(strings.ToLower(text), func(r rune) bool { return !unicode.IsLetter(r) && !unicode.IsDigit(r) && !unicode.IsMark(r) })
}
func (s *Store) searchSnapshot() []domain.SearchResult {
	s.LocalActionsMu.RLock()
	defer s.LocalActionsMu.RUnlock()
	s.Mu.RLock()
	var documents []domain.SearchResult
	for peer, list := range s.Messages {
		for _, message := range list {
			if domain.IsConversationMessage(message) && message.WithdrawalKey == "" {
				documents = append(documents, domain.SearchResult{ConversationID: peer, Title: peer, Message: domain.LocalMessageView{MessagePayload: *cloneMessage(message), LocalEdit: s.localEditLocked([]string{peer}, message.ID), SharedEdit: s.directSharedViewLocked(peer, message)}})
			}
		}
	}
	s.Mu.RUnlock()
	for i := range documents {
		if peer, ok := s.PeerRegistry.Lookup(documents[i].ConversationID); ok {
			documents[i].ConversationID = peer.ID
			documents[i].Title = peer.DisplayName
		}
	}
	for _, record := range s.ListGroupRecords() {
		if record.Hidden {
			continue
		}
		for _, m := range record.Messages {
			s.Mu.RLock()
			deleted := s.DeletedMessages["group:"+record.Group.ID][m.ID] > 0
			edit := s.localEditLocked([]string{"group:" + record.Group.ID}, m.ID)
			shared := s.groupSharedViewLocked(m)
			s.Mu.RUnlock()
			if deleted || m.WithdrawalKey != "" {
				continue
			}
			documents = append(documents, domain.SearchResult{ConversationID: record.Group.ID, Group: true, Title: record.Group.Name, Message: domain.LocalMessageView{MessagePayload: domain.MessagePayload{FileAttachment: m.FileAttachment, ID: m.ID, GroupID: m.GroupID, Body: m.Body, From: m.SenderName, SenderPeerID: m.SenderID, To: m.GroupID, Timestamp: m.Timestamp, Outgoing: m.Outgoing, Status: m.Status}, LocalEdit: edit, SharedEdit: shared}})
		}
	}
	sort.Slice(documents, func(i, j int) bool {
		a, b := documents[i], documents[j]
		if a.Message.Timestamp != b.Message.Timestamp {
			return a.Message.Timestamp > b.Message.Timestamp
		}
		return a.ConversationID+a.Message.ID < b.ConversationID+b.Message.ID
	})
	seen := make(map[string]bool)
	unique := documents[:0]
	for _, doc := range documents {
		key := fmt.Sprint(doc.Group) + doc.ConversationID + ":" + doc.Message.ID
		if !seen[key] {
			seen[key] = true
			unique = append(unique, doc)
		}
	}
	return unique
}

// The index is derived from local JSON history; a changed fingerprint rebuilds it.
// Snapshots release history locks before indexing and filtering.
func (s *Store) Search(q domain.SearchQuery) (domain.SearchResponse, error) {
	response := domain.SearchResponse{Results: []domain.SearchResult{}}
	if len([]rune(q.Text)) > 256 || len(q.Sender) > 256 || q.Offset < 0 || q.Offset > 1000000 || q.After < 0 || q.Before < 0 || q.Before > 0 && q.After > q.Before {
		return response, fmt.Errorf("invalid search filters")
	}
	if q.Kind != "" && q.Kind != "any" && q.Kind != "text" && q.Kind != "file" && q.Kind != "image" {
		return response, fmt.Errorf("invalid attachment filter")
	}
	if q.Limit <= 0 || q.Limit > 100 {
		q.Limit = 50
	}
	response.Offset = q.Offset
	documents := s.searchSnapshot()
	hash := fnv.New64a()
	for _, doc := range documents {
		m := doc.Message
		fmt.Fprintf(hash, "%s\x00%t\x00%s\x00%s\x00%s\x00%d\x00", doc.ConversationID, doc.Group, m.ID, m.DisplayBody(), m.From, m.Timestamp)
		if m.LocalEdit != nil {
			fmt.Fprintf(hash, "local:%d:%d\x00", m.LocalEdit.Revision, m.LocalEdit.EditedAt)
		}
		if m.FileAttachment != nil {
			fmt.Fprintf(hash, "%s:%s:%s", m.FileAttachment.ID, m.FileAttachment.Name, m.FileAttachment.Type)
		}
	}
	s.SearchMu.Lock()
	defer s.SearchMu.Unlock()
	if s.SearchIndex == nil || s.SearchHash != hash.Sum64() {
		s.SearchIndex = make(map[string][]int)
		s.SearchDocuments = documents
		s.SearchHash = hash.Sum64()
		for index, doc := range documents {
			body := doc.Message.DisplayBody() + " " + doc.Message.From
			if doc.Message.FileAttachment != nil {
				body += " " + doc.Message.FileAttachment.Name
			}
			seen := make(map[string]bool)
			for _, term := range searchTerms(body) {
				if !seen[term] {
					s.SearchIndex[term] = append(s.SearchIndex[term], index)
					seen[term] = true
				}
			}
		}
	}
	var candidates map[int]bool
	for _, term := range searchTerms(q.Text) {
		matches := make(map[int]bool)
		for word, indices := range s.SearchIndex {
			if strings.Contains(word, term) {
				for _, index := range indices {
					matches[index] = true
				}
			}
		}
		if candidates == nil {
			candidates = matches
		} else {
			for index := range candidates {
				if !matches[index] {
					delete(candidates, index)
				}
			}
		}
	}
	for index, doc := range s.SearchDocuments {
		m := doc.Message
		if candidates != nil && !candidates[index] {
			continue
		}
		if q.Conversation != "" && doc.ConversationID != q.Conversation {
			continue
		}
		if q.Sender != "" && !strings.Contains(strings.ToLower(m.From+" "+m.SenderPeerID), strings.ToLower(q.Sender)) {
			continue
		}
		if q.After > 0 && m.Timestamp < q.After || q.Before > 0 && m.Timestamp > q.Before {
			continue
		}
		file := m.FileAttachment
		if q.Kind == "text" && file != nil || q.Kind == "file" && file == nil || q.Kind == "image" && (file == nil || !strings.HasPrefix(file.Type, "image/")) {
			continue
		}
		if response.Total >= q.Offset && len(response.Results) < q.Limit {
			copy := doc
			copy.Message.MessagePayload = *cloneMessage(&doc.Message.MessagePayload)
			if doc.Message.LocalEdit != nil {
				edit := *doc.Message.LocalEdit
				copy.Message.LocalEdit = &edit
			}
			response.Results = append(response.Results, copy)
		}
		response.Total++
	}
	return response, nil
}
