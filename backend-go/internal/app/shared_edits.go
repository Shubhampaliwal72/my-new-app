package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) SaveSharedEdit(req domain.SharedEditSave) error {
	sender, ok := s.Sender.(interface {
		SaveSharedEdit(domain.SharedEditSave) error
	})
	if !ok {
		return fmt.Errorf("shared editing unavailable")
	}
	return sender.SaveSharedEdit(req)
}
