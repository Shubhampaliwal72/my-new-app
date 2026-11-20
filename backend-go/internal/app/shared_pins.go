package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) PinMessage(req domain.PinSave) error {
	sender, ok := s.Sender.(interface{ PinMessage(domain.PinSave) error })
	if !ok {
		return fmt.Errorf("shared pins are unavailable")
	}
	return sender.PinMessage(req)
}
