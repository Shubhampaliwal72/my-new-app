package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) BeginFileJob() (domain.FileJob, error) {
	store, ok := s.Store.(domain.FileResourceStore)
	if !ok {
		return nil, fmt.Errorf("file resource protection is unavailable")
	}
	return store.BeginFileJob("")
}
