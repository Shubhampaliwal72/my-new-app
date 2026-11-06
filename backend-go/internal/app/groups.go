package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Service) GroupList() []domain.GroupView {
	groups := []domain.GroupView{}
	if repo, ok := s.Store.(domain.GroupRepository); ok {
		for _, record := range repo.ListGroupRecords() {
			if record.Hidden {
				continue
			}
			groups = append(groups, domain.GroupSummary(record))
		}
	}
	return groups
}
func (s *Service) GroupHistory(id string) ([]domain.LocalGroupMessageView, error) {
	if repo, ok := s.Store.(interface {
		LocalGroupHistory(string) ([]domain.LocalGroupMessageView, error)
	}); ok {
		return repo.LocalGroupHistory(id)
	}
	if repo, ok := s.Store.(domain.GroupRepository); ok {
		if group, exists := repo.GetGroupRecord(id); exists && !group.Hidden {
			views := []domain.LocalGroupMessageView{}
			for _, message := range group.Messages {
				views = append(views, domain.LocalGroupMessageView{GroupMessage: message})
			}
			return views, nil
		}
	}
	return nil, fmt.Errorf("group not found")
}

func (s *Service) ManageGroup(id string, req domain.ManageGroupRequest) (domain.GroupView, error) {
	if actions, ok := s.Sender.(interface {
		ManageGroup(string, domain.ManageGroupRequest) (domain.GroupView, error)
	}); ok {
		return actions.ManageGroup(id, req)
	}
	return domain.GroupView{}, fmt.Errorf("group management unavailable")
}
func (s *Service) CreateGroup(req domain.CreateGroupRequest) (domain.GroupView, error) {
	if actions, ok := s.Sender.(domain.GroupActions); ok {
		return actions.CreateGroup(req)
	}
	return domain.GroupView{}, fmt.Errorf("groups unavailable")
}
func (s *Service) SendGroupMessage(id string, req domain.GroupSendRequest) (domain.GroupMessage, error) {
	if actions, ok := s.Sender.(domain.GroupActions); ok {
		return actions.SendGroupMessage(id, req)
	}
	return domain.GroupMessage{}, fmt.Errorf("groups unavailable")
}
func (s *Service) ReadGroup(id string) error {
	if repo, ok := s.Store.(domain.GroupRepository); ok {
		if _, exists := repo.GetGroupRecord(id); exists {
			repo.ReadGroup(id)
			s.Publisher.BroadcastTopic("/topic/groups", map[string]string{"groupId": id})
			return nil
		}
	}
	return fmt.Errorf("group not found")
}
func (s *Service) RetryGroupInvitations(id string) error {
	if actions, ok := s.Sender.(domain.GroupActions); ok {
		return actions.RetryGroupInvitations(id)
	}
	return fmt.Errorf("groups unavailable")
}
