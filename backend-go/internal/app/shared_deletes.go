package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

type deletionSender interface {
	ReviewSharedDelete(domain.DeleteSave) (domain.DeleteReview, error)
	SaveSharedDelete(domain.DeleteSave) error
	SharedDeletionStatuses(string) []domain.SharedDeleteStatus
}

func (s *Service) deletionSender() (deletionSender, error) {
	v, ok := s.Sender.(deletionSender)
	if !ok {
		return nil, fmt.Errorf("shared deletion unavailable")
	}
	return v, nil
}
func (s *Service) ReviewSharedDelete(req domain.DeleteSave) (domain.DeleteReview, error) {
	v, e := s.deletionSender()
	if e != nil {
		return domain.DeleteReview{}, e
	}
	return v.ReviewSharedDelete(req)
}
func (s *Service) SaveSharedDelete(req domain.DeleteSave) error {
	v, e := s.deletionSender()
	if e != nil {
		return e
	}
	return v.SaveSharedDelete(req)
}
func (s *Service) SharedDeletionStatuses(peer string) []domain.SharedDeleteStatus {
	v, e := s.deletionSender()
	if e != nil {
		return []domain.SharedDeleteStatus{}
	}
	return v.SharedDeletionStatuses(peer)
}
