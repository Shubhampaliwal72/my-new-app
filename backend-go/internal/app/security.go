package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

// Security is optional only in legacy isolated fixtures. Production always
// mounts the concrete policy and retains identity binding with scheduled jobs.
func (s *Service) securityTarget(target string) (string, error) {
	if policy, ok := s.Security.(interface{ DeviceFor(string) (string, error) }); ok {
		return policy.DeviceFor(target)
	}
	if s.Security != nil {
		return "", fmt.Errorf("device security unavailable")
	}
	return "", nil
}
func (s *Service) groupBinding(group domain.Group) (string, error) {
	if policy, ok := s.Security.(interface {
		GroupBinding(domain.Group) (string, error)
	}); ok {
		return policy.GroupBinding(group)
	}
	if s.Security != nil {
		return "", fmt.Errorf("group security unavailable")
	}
	return "", nil
}
