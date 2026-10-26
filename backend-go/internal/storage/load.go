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
		Profile  domain.Profile                      `json:"profile"`
		Peers    map[string]*domain.Peer             `json:"peers"`
		Messages map[string][]*domain.MessagePayload `json:"messages"`
		Groups   []domain.GroupRecord                `json:"groups"`
	}
	if err := json.Unmarshal(data, &dump); err == nil {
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
