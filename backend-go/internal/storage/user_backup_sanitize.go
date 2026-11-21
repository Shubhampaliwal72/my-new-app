package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
	"strings"
)

func sanitizeBackupSnapshot(src *historySnapshot) *historySnapshot {
	d := &historySnapshot{SchemaVersion: historySchemaVersion, Profile: domain.Profile{DisplayName: src.Profile.DisplayName}, Messages: map[string][]*domain.MessagePayload{}, Groups: []domain.GroupRecord{}}
	for key, list := range src.Messages {
		for _, msg := range list {
			if clean := backupMessage(msg); clean != nil {
				d.Messages[key] = append(d.Messages[key], clean)
			}
		}
	}
	for _, srcGroup := range src.Groups {
		group := domain.Group{ID: srcGroup.Group.ID, Name: srcGroup.Group.Name, CreatedAt: srcGroup.Group.CreatedAt}
		record := domain.GroupRecord{Group: group, SelfID: "archived-history", Messages: []domain.GroupMessage{}, Outbox: map[string]*domain.MessagePayload{}}
		for _, msg := range srcGroup.Messages {
			if clean, ok := backupGroupMessage(msg); ok {
				record.Messages = append(record.Messages, clean)
			}
		}
		d.Groups = append(d.Groups, record)
	}
	sort.Slice(d.Groups, func(i, j int) bool { return d.Groups[i].Group.ID < d.Groups[j].Group.ID })
	return d
}
func backupMessage(src *domain.MessagePayload) *domain.MessagePayload {
	if !domain.IsConversationMessage(src) {
		return nil
	}
	m := &domain.MessagePayload{ID: src.ID, Type: src.Type, From: src.From, To: src.To, Body: src.Body, Timestamp: src.Timestamp, CreatedAt: src.CreatedAt, Outgoing: src.Outgoing, Status: src.Status, DisplayName: src.DisplayName, ReplyToMessageID: src.ReplyToMessageID}
	if src.FileAttachment != nil {
		f := *src.FileAttachment
		m.FileAttachment = &f
	}
	return m
}
func backupGroupMessage(src domain.GroupMessage) (domain.GroupMessage, bool) {
	if strings.TrimSpace(src.ID) == "" || strings.TrimSpace(src.GroupID) == "" {
		return domain.GroupMessage{}, false
	}
	m := domain.GroupMessage{ID: src.ID, GroupID: src.GroupID, SenderName: src.SenderName, Body: src.Body, Timestamp: src.Timestamp, Outgoing: src.Outgoing, Read: src.Read, Status: src.Status, ReplyToMessageID: src.ReplyToMessageID}
	if src.FileAttachment != nil {
		f := *src.FileAttachment
		m.FileAttachment = &f
	}
	return m, true
}
func referencedAttachments(d *historySnapshot) []string {
	set := map[string]bool{}
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil && m.FileAttachment != nil {
				set[m.FileAttachment.ID] = true
			}
		}
	}
	for _, g := range d.Groups {
		for _, m := range g.Messages {
			if m.FileAttachment != nil {
				set[m.FileAttachment.ID] = true
			}
		}
	}
	ids := make([]string, 0, len(set))
	for id := range set {
		if domain.ValidAttachmentID(id) {
			ids = append(ids, id)
		}
	}
	sort.Strings(ids)
	return ids
}
func setAttachmentMeta(d *historySnapshot, id string, meta domain.FileAttachment) {
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil && m.FileAttachment != nil && m.FileAttachment.ID == id {
				f := meta
				m.FileAttachment = &f
			}
		}
	}
	for i := range d.Groups {
		for j := range d.Groups[i].Messages {
			m := &d.Groups[i].Messages[j]
			if m.FileAttachment != nil && m.FileAttachment.ID == id {
				f := meta
				m.FileAttachment = &f
			}
		}
	}
}
func attachmentMetadata(d *historySnapshot, id string) domain.FileAttachment {
	for _, list := range d.Messages {
		for _, m := range list {
			if m != nil && m.FileAttachment != nil && m.FileAttachment.ID == id {
				return *m.FileAttachment
			}
		}
	}
	for _, g := range d.Groups {
		for _, m := range g.Messages {
			if m.FileAttachment != nil && m.FileAttachment.ID == id {
				return *m.FileAttachment
			}
		}
	}
	return domain.FileAttachment{}
}
