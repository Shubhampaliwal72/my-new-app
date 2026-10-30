package storage

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
)

func (s *Store) LoadFromDisk() {
	data, err := os.ReadFile(s.DataFile)
	if err != nil {
		return
	}
	var dump struct {
		LocalEdits      map[string]map[string]domain.LocalMessageEdit `json:"localEdits"`
		DeletedMessages map[string]map[string]int64                   `json:"deletedMessages"`
		SchemaVersion   int                                           `json:"schemaVersion"`
		Scheduled       []domain.ScheduledMessage                     `json:"scheduled"`
		Profile         domain.Profile                                `json:"profile"`
		Peers           map[string]*domain.Peer                       `json:"peers"`
		Messages        map[string][]*domain.MessagePayload           `json:"messages"`
		Groups          []domain.GroupRecord                          `json:"groups"`
	}
	if err := json.Unmarshal(data, &dump); err == nil {
		s.LocalEdits = dump.LocalEdits
		s.DeletedMessages = dump.DeletedMessages
		s.Scheduled = make(map[string]domain.ScheduledMessage)
		for _, job := range dump.Scheduled {
			if job.ID != "" && job.DueAt > 0 && len(job.Body) <= 80000 && len(s.Scheduled) < 500 {
				s.Scheduled[job.ID] = job
			}
		}
		if dump.SchemaVersion < 2 {
			if backup, err := os.OpenFile(s.DataFile+".before-feature-expansion.bak", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600); err == nil {
				_, _ = backup.Write(data)
				_ = backup.Sync()
				_ = backup.Close()
			}
		}
		if dump.SchemaVersion < 3 {
			if backup, err := os.OpenFile(s.DataFile+".before-local-actions.bak", os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600); err == nil {
				_, _ = backup.Write(data)
				_ = backup.Sync()
				_ = backup.Close()
			}
		}
		s.Groups = make(map[string]domain.GroupRecord)
		for _, group := range dump.Groups {
			if group.Group.ID != "" {
				s.Groups[group.Group.ID] = domain.CopyGroupRecord(group)
			}
		}
		if dump.Profile.DisplayName != "" {
			s.Profile.DisplayName = dump.Profile.DisplayName
		}
		if dump.Profile.ManualIPOverride != "" {
			s.Profile.ManualIPOverride = dump.Profile.ManualIPOverride
		}
		if dump.Peers != nil {
			s.Peers = dump.Peers
		}
		if dump.Messages != nil {
			s.Messages = dump.Messages
			for peer, list := range s.Messages {
				clean := make([]*domain.MessagePayload, 0, len(list))
				for _, message := range list {
					if domain.IsConversationMessage(message) {
						clean = append(clean, message)
					}
				}
				s.Messages[peer] = clean
			}
		}
	}
}

func (s *Store) SaveToDisk() {
	s.NotifySave()
}

func (s *Store) NotifySave() {
	if s.PersistenceWriter != nil {
		s.PersistenceWriter.Notify()
	}
}
