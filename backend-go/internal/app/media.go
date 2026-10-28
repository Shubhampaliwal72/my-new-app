package app

import "fmt"

func (s *Service) Thumbnail(id string) ([]byte, error) {
	store, ok := s.Store.(interface{ Thumbnail(string) ([]byte, error) })
	if !ok {
		return nil, fmt.Errorf("image previews unavailable")
	}
	return store.Thumbnail(id)
}
