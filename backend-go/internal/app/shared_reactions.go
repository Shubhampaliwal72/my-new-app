package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) ReactToMessage(req domain.ReactionSave) error {
	sender, ok := s.Sender.(interface {
		ReactToMessage(domain.ReactionSave) error
	})
	if !ok {
		return fmt.Errorf("message reactions are unavailable")
	}
	return sender.ReactToMessage(req)
}
