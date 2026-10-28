package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) Search(q domain.SearchQuery) (domain.SearchResponse, error) {
	store, ok := s.Store.(interface {
		Search(domain.SearchQuery) (domain.SearchResponse, error)
	})
	if !ok {
		return domain.SearchResponse{}, fmt.Errorf("history search unavailable")
	}
	return store.Search(q)
}
