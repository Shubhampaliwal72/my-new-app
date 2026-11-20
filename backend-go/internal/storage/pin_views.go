package storage

import "github.com/yourname/messenger-backend/internal/domain"

func (s *Store) PinView(peer, messageID string) domain.PinView {
	target, _, err := s.PinEvidence(peer, messageID)
	if err != nil {
		return domain.PinView{State: "none"}
	}
	s.ProfileMu.RLock()
	self := domain.PinActorKey(s.Profile.DeviceID)
	s.ProfileMu.RUnlock()
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	stored, ok := s.SharedPins.Targets[target.Original]
	if !ok {
		return domain.PinView{State: "none"}
	}
	view := domain.PinView{State: "none"}
	for actor, value := range stored.Actors {
		if value.Active {
			view.Count++
			if actor == self {
				view.PinnedByMe = true
			}
		}
	}
	view.Pinned = view.Count > 0
	if own, exists := stored.Actors[self]; exists && own.Operation != "" {
		view.State = "confirmed"
		for _, row := range s.SharedPins.Outbox {
			request := row.Request
			if request.Original != target.Original || request.Actor != self || request.Operation != own.Operation {
				continue
			}
			view.Intended++
			if row.State == "confirmed" {
				view.Confirmed++
			}
			if row.State == "pending" {
				view.State = "pending"
			}
			if row.State == "paused" {
				view.State = "not-confirmed"
			}
		}
		if view.Intended > 0 && view.Confirmed == view.Intended {
			view.State = "confirmed"
		}
	} else if view.Pinned {
		view.State = "received"
	}
	return view
}

func (s *Store) PinCanManage(peer, messageID string) bool {
	target, _, err := s.PinEvidence(peer, messageID)
	if err != nil {
		return false
	}
	s.ProfileMu.RLock()
	self := s.Profile.DeviceID
	s.ProfileMu.RUnlock()
	if target.Scope == "direct" {
		return self == target.Author || self == target.Recipient
	}
	if target.Group == nil || domain.VerifyGroupEvidence(*target.Group) != nil {
		return false
	}
	s.Mu.RLock()
	record, ok := s.Groups[target.Conversation]
	s.Mu.RUnlock()
	return ok && !record.Hidden && domain.GroupState(record) == "active" && record.Group.OwnerDeviceID == self && domain.VerifyGroupEvidence(record.Group) == nil
}
