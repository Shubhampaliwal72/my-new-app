package storage

import (
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

// PrepareOutgoingGroupTransfers persists one immutable transfer per recipient
// before the network queue can observe the group's file envelopes.
func (s *Store) PrepareOutgoingGroupTransfers(groupID string, envelopes []*domain.MessagePayload) error {
	if groupID == "" || len(envelopes) == 0 {
		return fmt.Errorf("invalid group transfer batch")
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		key := "group:" + groupID
		var group *domain.GroupRecord
		for i := range d.Groups {
			if d.Groups[i].Group.ID == groupID {
				group = &d.Groups[i]
				break
			}
		}
		if group == nil || group.Hidden || domain.GroupState(*group) != "active" || group.PendingApproval {
			return false, fmt.Errorf("group is unavailable for file delivery")
		}
		for _, wire := range envelopes {
			if wire == nil || wire.TransferID == "" || wire.FileAttachment == nil || wire.GroupEnvelope == nil || wire.GroupEnvelope.Message == nil || wire.GroupEnvelope.GroupID != groupID || wire.GroupEnvelope.Revision != group.Group.Revision || wire.TransferOccurrence == "" || wire.DeviceID == "" || wire.TargetDeviceID == "" || wire.PairingID == "" {
				return false, fmt.Errorf("invalid group transfer binding")
			}
			message := wire.GroupEnvelope.Message
			if message.FileAttachment == nil || *message.FileAttachment != *wire.FileAttachment || !groupHasDevice(group.Group, wire.DeviceID) {
				return false, fmt.Errorf("group file message does not match transfer")
			}
			present := false
			for _, old := range group.Messages {
				if old.ID == message.ID && old.Outgoing && old.FileAttachment != nil && *old.FileAttachment == *wire.FileAttachment {
					present = true
					break
				}
			}
			if !present || d.DeletedMessages[key][message.ID] > 0 {
				return false, fmt.Errorf("group message no longer exists")
			}
			desc := domain.TransferDescriptor{ID: wire.TransferID, Sender: wire.DeviceID, Recipient: wire.TargetDeviceID, Pairing: wire.PairingID, MessageID: message.ID, Occurrence: wire.TransferOccurrence, Conversation: groupID, GroupRevision: fmt.Sprint(group.Group.Revision), File: *wire.FileAttachment}
			if err := desc.Validate(); err != nil {
				return false, err
			}
			if _, exists := d.Transfers.Records[desc.ID]; exists {
				return false, fmt.Errorf("transfer ID already exists")
			}
			if len(d.Transfers.Records) >= domain.TransferTerminalLimit {
				return false, fmt.Errorf("transfer protection ledger is full; no records were removed")
			}
			d.Transfers.Records[desc.ID] = domain.TransferRecord{Descriptor: desc, Owner: desc.Sender, Peer: key, Direction: "send", State: "interrupted", HistoryEpoch: d.Clear.Epoch, HistoryThrough: d.Clear.Cleared[key]}
		}
		return true, nil
	}, func(*historySnapshot) {})
}
