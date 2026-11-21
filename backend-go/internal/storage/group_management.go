package storage

import "github.com/yourname/messenger-backend/internal/domain"

// Keep history and the latest delivery state while atomically committing a
// membership revision and its durable notifications before acknowledging it.
func (s *Store) CommitGroupState(record domain.GroupRecord, controls []*domain.MessagePayload) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		record = domain.CopyGroupRecord(record)
		index := -1
		for i, old := range d.Groups {
			if old.Group.ID == record.Group.ID {
				index = i
				record.Messages, record.Outbox = old.Messages, old.Outbox
				break
			}
		}
		prepareGroupCommit(d, &record, controls)
		if index < 0 {
			d.Groups = append(d.Groups, record)
		} else {
			d.Groups[index] = record
		}
		return true, nil
	}, func(d *historySnapshot) {
		s.Groups = make(map[string]domain.GroupRecord, len(d.Groups))
		for _, group := range d.Groups {
			s.Groups[group.Group.ID] = group
		}
		s.LocalEdits, s.DeletedMessages, s.Clear = d.LocalEdits, d.DeletedMessages, d.Clear
	})
}

func prepareGroupCommit(d *historySnapshot, record *domain.GroupRecord, controls []*domain.MessagePayload) {
	key := "group:" + record.Group.ID
	if record.Outbox == nil {
		record.Outbox = make(map[string]*domain.MessagePayload)
	}
	for id, wire := range record.Outbox {
		e := wire.GroupEnvelope
		if e == nil {
			continue
		}
		if e.Kind == "invite" && e.Revision != record.Group.Revision || e.Kind == "update" && e.Revision < record.Group.Revision || e.Kind == "leave" && !domain.GroupHasMember(record.Group, record.SelfID) {
			delete(record.Outbox, id)
			continue
		}
		if e.Kind == "message" && domain.IsPending(wire.Status) && (domain.GroupState(*record) != "active" || e.Revision != record.Group.Revision || !domain.GroupHasMember(record.Group, e.RecipientID)) {
			wire.Status, wire.ErrorMessage = "FAILED", "Group membership changed before delivery. Review the group before retrying."
			for i := range record.Messages {
				if e.Message != nil && record.Messages[i].ID == e.Message.ID {
					message := domain.CopyGroupMessage(record.Messages[i])
					message.Deliveries[e.RecipientID] = "FAILED"
					message.Status = "FAILED"
					record.Messages[i] = message
				}
			}
		}
	}
	for _, wire := range controls {
		if e := wire.GroupEnvelope; e != nil && e.Kind == "message" && e.Message != nil {
			for _, original := range record.Messages {
				if original.ID == e.Message.ID && original.EditProvenance != nil && original.EditProvenance.Group != nil && original.EditProvenance.Group.Revision != e.Revision {
					invalidateSharedOriginal(d.SharedEdits, original.EditProvenance)
				}
			}
		}
		if e := wire.GroupEnvelope; e != nil && e.Kind == "invite" {
			// Keep only the latest durable invitation attempt for this exact
			// recipient and revision. A new attempt has a fresh ID so transport
			// deduplication cannot suppress an owner-requested resend.
			for id, old := range record.Outbox {
				if old == nil {
					continue
				}
				previous := old.GroupEnvelope
				if id != wire.ID && previous != nil && previous.Kind == "invite" && previous.Revision == e.Revision && previous.RecipientID == e.RecipientID {
					delete(record.Outbox, id)
				}
			}
		}
		record.Outbox[wire.ID] = domain.CopyGroupPayload(wire)
		applyGroupDelivery(record, wire)
	}
	if record.Hidden {
		pruneReactionsForGroup(d, record.Group.ID)
		record.Messages = []domain.GroupMessage{}
		for id, wire := range record.Outbox {
			if !domain.DurableGroupControl(wire) {
				delete(record.Outbox, id)
			}
		}
		delete(d.LocalEdits, key)
		delete(d.DeletedMessages, key)
	}
}
