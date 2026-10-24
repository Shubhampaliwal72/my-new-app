package storage

import "github.com/yourname/messenger-backend/internal/domain"

import (
	"encoding/json"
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
	}
	if err := json.Unmarshal(data, &dump); err == nil {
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
