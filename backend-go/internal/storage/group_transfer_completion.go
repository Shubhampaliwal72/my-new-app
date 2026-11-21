package storage

import (
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

// Group message insertion and the completed outcome are separate existing
// transactions; this final check makes a late clear/delete/membership change
// leave the transfer unconfirmed instead of reviving its message.
func (s *Store) CompleteGroupTransfer(id string, wire domain.MessagePayload) error {
	if wire.GroupEnvelope == nil || wire.GroupEnvelope.Message == nil || wire.FileAttachment == nil {
		return fmt.Errorf("invalid group transfer completion")
	}
	e := wire.GroupEnvelope
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok || r.Direction != "receive" || r.State != "publishing" || !r.PublishIntent || r.Descriptor.File != *wire.FileAttachment || r.Descriptor.MessageID != e.Message.ID || r.Descriptor.Conversation != e.GroupID || r.Descriptor.GroupRevision != fmt.Sprint(e.Revision) || r.Descriptor.Sender != wire.AuthenticatedDeviceID || r.Descriptor.Recipient != wire.TargetDeviceID || r.Peer != "group:"+e.GroupID {
			return false, fmt.Errorf("group transfer binding changed")
		}
		if _, deleted := d.DeletedMessages[r.Peer][e.Message.ID]; deleted {
			return false, fmt.Errorf("group message was removed before transfer completed")
		}
		for i := range d.Groups {
			g := &d.Groups[i]
			if g.Group.ID != e.GroupID {
				continue
			}
			if g.Hidden || g.PendingApproval || domain.GroupState(*g) != "active" || g.Group.Revision != e.Revision || !groupHasDevice(g.Group, r.Descriptor.Sender) || !groupHasDevice(g.Group, r.Descriptor.Recipient) {
				return false, fmt.Errorf("group membership changed")
			}
			found := false
			for _, m := range g.Messages {
				if m.ID == e.Message.ID {
					if m.FileAttachment == nil || *m.FileAttachment != *wire.FileAttachment {
						return false, fmt.Errorf("group message conflicts")
					}
					found = true
				}
			}
			if !found {
				return false, fmt.Errorf("group message was removed before transfer completed")
			}
			r.State = "completed"
			d.Transfers.Records[id] = r
			return true, nil
		}
		return false, fmt.Errorf("group was removed before transfer completed")
	}, func(d *historySnapshot) { s.Transfers = d.Transfers })
	if err == nil {
		_ = s.cleanupCompletedTransfer(id)
	}
	return err
}
