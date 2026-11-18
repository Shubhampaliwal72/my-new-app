package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func (s *Service) DeleteLocalMessage(peer, id string) error {
	if peer == "" || id == "" || len(id) > 200 || len(peer) > 256 {
		return fmt.Errorf("invalid local message")
	}
	if strings.HasPrefix(peer, "group:") {
		store, ok := s.Store.(interface{ DeleteLocalGroupMessage(string, string) error })
		if !ok {
			return fmt.Errorf("group deletion unavailable")
		}
		if err := store.DeleteLocalGroupMessage(strings.TrimPrefix(peer, "group:"), id); err != nil {
			return err
		}
		if s.Publisher != nil {
			s.Publisher.BroadcastTopic("/topic/groups", map[string]string{"groupId": strings.TrimPrefix(peer, "group:")})
		}
		return nil
	}
	store, ok := s.Store.(interface{ DeleteMessage(string, string) bool })
	if durable, ok := s.Store.(interface{ DeleteLocalDirectMessage(string, string) error }); ok {
		return durable.DeleteLocalDirectMessage(peer, id)
	}
	if !ok {
		return fmt.Errorf("local deletion unavailable")
	}
	store.DeleteMessage(peer, id)
	return nil
}

func (s *Service) EditLocalMessage(req domain.LocalEditRequest) (domain.LocalMessageEdit, error) {
	store, ok := s.Store.(interface {
		EditLocalMessage(domain.LocalEditRequest) (domain.LocalMessageEdit, error)
	})
	if !ok {
		return domain.LocalMessageEdit{}, fmt.Errorf("local editing unavailable")
	}
	edit, err := store.EditLocalMessage(req)
	if err == nil && s.Publisher != nil && strings.HasPrefix(req.PeerID, "group:") {
		s.Publisher.BroadcastTopic("/topic/groups", map[string]string{"groupId": strings.TrimPrefix(req.PeerID, "group:")})
	}
	return edit, err
}
