package app

import "fmt"

func (s *Service) GroupSecurity(id, action string) error {
	if actions, ok := s.Sender.(interface {
		SecureGroup(string) error
		AcceptSecureGroup(string) error
	}); ok {
		if action == "secure" {
			return actions.SecureGroup(id)
		}
		if action == "accept" {
			return actions.AcceptSecureGroup(id)
		}
	}
	return fmt.Errorf("group security action unavailable")
}
