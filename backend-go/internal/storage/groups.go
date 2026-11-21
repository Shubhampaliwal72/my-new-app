package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"sort"
)

func (s *Store) ListGroupRecords() []domain.GroupRecord {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	groups := make([]domain.GroupRecord, 0, len(s.Groups))
	for _, g := range s.Groups {
		groups = append(groups, domain.CopyGroupRecord(g))
	}
	sort.Slice(groups, func(i, j int) bool { return groups[i].Group.CreatedAt < groups[j].Group.CreatedAt })
	return groups
}
func (s *Store) GetGroupRecord(id string) (domain.GroupRecord, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	g, ok := s.Groups[id]
	return domain.CopyGroupRecord(g), ok
}
func (s *Store) PutGroupRecord(record domain.GroupRecord) bool {
	s.Mu.Lock()
	if s.Groups == nil {
		s.Groups = make(map[string]domain.GroupRecord)
	}
	_, exists := s.Groups[record.Group.ID]
	if !exists {
		s.Groups[record.Group.ID] = domain.CopyGroupRecord(record)
	}
	s.Mu.Unlock()
	if !exists {
		s.NotifySave()
	}
	return !exists
}
func (s *Store) InsertGroupMessage(id string, message domain.GroupMessage, envelopes []*domain.MessagePayload) bool {
	s.Mu.Lock()
	if s.withdrawnGroupLocked(message) {
		s.Mu.Unlock()
		return false
	}
	g, ok := s.Groups[id]
	if !ok || s.DeletedMessages["group:"+id][message.ID] > 0 {
		s.Mu.Unlock()
		return false
	}
	for _, old := range g.Messages {
		if old.ID == message.ID {
			s.Mu.Unlock()
			return false
		}
	}
	g.Messages = append(g.Messages, domain.CopyGroupMessage(message))
	s.captureSharedOriginalLocked("group:"+id, message.EditProvenance)
	s.captureDeleteEvidenceLocked(message.DeleteProvenance)
	if g.Outbox == nil {
		g.Outbox = make(map[string]*domain.MessagePayload)
	}
	for _, wire := range envelopes {
		if wire != nil {
			g.Outbox[wire.ID] = domain.CopyGroupPayload(wire)
		}
	}
	s.Groups[id] = g
	s.Mu.Unlock()
	s.NotifySave()
	return true
}
func (s *Store) GroupDelivery(group, id string) (*domain.MessagePayload, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	m, ok := s.Groups[group].Outbox[id]
	return domain.CopyGroupPayload(m), ok
}
func (s *Store) QueueGroupEnvelopes(id string, envelopes []*domain.MessagePayload) {
	s.Mu.Lock()
	g, ok := s.Groups[id]
	if ok {
		if g.Outbox == nil {
			g.Outbox = make(map[string]*domain.MessagePayload)
		}
		for _, m := range envelopes {
			g.Outbox[m.ID] = domain.CopyGroupPayload(m)
		}
		s.Groups[id] = g
	}
	s.Mu.Unlock()
	s.NotifySave()
}
func (s *Store) UpdateGroupDelivery(message *domain.MessagePayload) {
	if message.GroupEnvelope == nil {
		return
	}
	e := message.GroupEnvelope
	s.Mu.Lock()
	g, exists := s.Groups[e.GroupID]
	old, ok := g.Outbox[message.ID]
	if !exists || !ok || old.GroupEnvelope == nil || old.GroupEnvelope.Revision != e.Revision || old.TargetDeviceID != message.TargetDeviceID || old.PairingID != message.PairingID || !domain.CanTransition(old.Status, message.Status) {
		s.Mu.Unlock()
		return
	}
	g.Outbox[message.ID] = domain.CopyGroupPayload(message)
	applyGroupDelivery(&g, message)
	s.Groups[e.GroupID] = g
	s.Mu.Unlock()
	s.NotifySave()
}
func (s *Store) PendingGroupEnvelopes() []*domain.MessagePayload {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	var pending []*domain.MessagePayload
	for _, g := range s.Groups {
		for _, message := range g.Outbox {
			if domain.IsPending(message.Status) {
				pending = append(pending, domain.CopyGroupPayload(message))
			}
		}
	}
	// Invitations are recovered before messages, including after an app restart.
	sort.SliceStable(pending, func(i, j int) bool {
		return pending[i].CreatedAt < pending[j].CreatedAt || pending[i].CreatedAt == pending[j].CreatedAt && pending[i].GroupEnvelope.Kind == "invite" && pending[j].GroupEnvelope.Kind != "invite"
	})
	return pending
}
func (s *Store) ReadGroup(id string) {
	s.Mu.Lock()
	g, ok := s.Groups[id]
	if ok {
		for i := range g.Messages {
			if !g.Messages[i].Outgoing {
				g.Messages[i].Read = true
			}
		}
		s.Groups[id] = g
	}
	s.Mu.Unlock()
	s.NotifySave()
}
