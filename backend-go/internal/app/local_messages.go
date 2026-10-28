package app

import "fmt"

func (s *Service) DeleteLocalMessage(peer, id string) error {
	if peer == "" || id == "" || len(id) > 200 || len(peer) > 256 {
		return fmt.Errorf("invalid local message")
	}
	store, ok := s.Store.(interface{ DeleteMessage(string, string) bool })
	if !ok {
		return fmt.Errorf("local deletion unavailable")
	}
	store.DeleteMessage(peer, id)
	return nil
}
