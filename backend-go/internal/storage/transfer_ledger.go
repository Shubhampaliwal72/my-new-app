package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// PrepareOutgoingFile atomically persists the message occurrence and immutable
// transfer binding. The network queue may only observe the message after this
// transaction has reached disk.
func (s *Store) PrepareOutgoingFile(peer string, m *domain.MessagePayload) error {
	if m == nil || !m.Outgoing || m.FileAttachment == nil || m.TransferID == "" || m.TransferOccurrence == "" || m.DeviceID == "" || m.TargetDeviceID == "" || m.PairingID == "" {
		return fmt.Errorf("invalid resumable file message")
	}
	desc := domain.TransferDescriptor{ID: m.TransferID, Sender: m.DeviceID, Recipient: m.TargetDeviceID, Pairing: m.PairingID, MessageID: m.ID, Occurrence: m.TransferOccurrence, Conversation: domain.DirectPinConversation(m.DeviceID, m.TargetDeviceID), File: *m.FileAttachment}
	if err := desc.Validate(); err != nil {
		return err
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		if _, exists := d.Transfers.Records[desc.ID]; exists {
			return false, fmt.Errorf("transfer ID already exists")
		}
		if len(d.Transfers.Records) >= domain.TransferTerminalLimit {
			return false, fmt.Errorf("transfer ledger is full; no protection records were removed")
		}
		for _, old := range d.Messages[peer] {
			if old != nil && old.ID == m.ID {
				return false, fmt.Errorf("message ID already exists")
			}
		}
		if d.Messages[peer] == nil {
			d.Messages[peer] = []*domain.MessagePayload{}
		}
		if !allocateSnapshotInstance(d.Clear, peer, m.ID) {
			return false, fmt.Errorf("history instance allocation failed")
		}
		copy := cloneMessage(m)
		d.Messages[peer] = append(d.Messages[peer], copy)
		d.Transfers.Records[desc.ID] = domain.TransferRecord{Descriptor: desc, Owner: desc.Sender, Peer: peer, Direction: "send", State: "interrupted", HistoryEpoch: d.Clear.Epoch, HistoryThrough: d.Clear.Cleared[peer]}
		return true, nil
	}, func(d *historySnapshot) { s.Messages = d.Messages; s.Transfers = d.Transfers })
}

func (s *Store) NewOutgoingTransfer(peer string, descriptor domain.TransferDescriptor) error {
	if err := descriptor.Validate(); err != nil {
		return err
	}
	return s.CreateTransfer(domain.TransferRecord{Descriptor: descriptor, Owner: descriptor.Sender, Peer: peer, Direction: "send", State: "interrupted"})
}

func (s *Store) ResumeTransfer(id string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok || r.Terminal() || r.Paused() || r.HistoryEpoch != d.Clear.Epoch || r.HistoryThrough != d.Clear.Cleared[r.Peer] {
			return false, fmt.Errorf("transfer is unavailable or its history scope changed")
		}
		if r.State == "publishing" && (r.Direction != "receive" || !r.PublishIntent) {
			return false, fmt.Errorf("invalid publication recovery state")
		}
		if r.State != "active" {
			r.State = "active"
			r.Error = ""
			d.Transfers.Records[id] = r
			return true, nil
		}
		return false, nil
	}, func(*historySnapshot) {})
}

func (s *Store) TouchTransferAttempt(id string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok || r.Terminal() || r.Paused() || r.HistoryEpoch != d.Clear.Epoch || r.HistoryThrough != d.Clear.Cleared[r.Peer] {
			return false, fmt.Errorf("transfer is unavailable")
		}
		r.State = "active"
		r.Error = ""
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func transferControlID() string {
	id, err := domain.ClearID()
	if err != nil {
		return fmt.Sprintf("%032x", uint64(time.Now().UnixNano()))
	}
	return id
}

func (s *Store) TransferControl(id, actor, action string) (domain.TransferControl, error) {
	var control domain.TransferControl
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok {
			return false, fmt.Errorf("transfer not found")
		}
		if r.Mode == "from-beginning" && r.State == "active" {
			return false, fmt.Errorf("whole-file send is active and cannot be paused or cancelled")
		}
		if r.State == "publishing" {
			return false, fmt.Errorf("transfer is finalizing; controls cannot interrupt publication")
		}
		if r.Terminal() {
			return false, fmt.Errorf("transfer is already %s", r.State)
		}
		var slot *domain.TransferControl
		if actor == r.Descriptor.Sender {
			slot = &r.SenderControl
		} else if actor == r.Descriptor.Recipient {
			slot = &r.RecipientControl
		} else {
			return false, fmt.Errorf("not a participant")
		}
		if action != "pause" && action != "resume" && action != "cancel" {
			return false, fmt.Errorf("invalid transfer control")
		}
		previous, _ := domain.ClearSequence(slot.Counter)
		if previous == ^uint64(0) {
			return false, fmt.Errorf("control sequence exhausted")
		}
		control = domain.TransferControl{Counter: fmt.Sprint(previous + 1), Operation: transferControlID(), Action: action}
		*slot = control
		r.ControlError = ""
		if action == "cancel" {
			r.State = "cancelled"
		} else if r.State != "publishing" {
			r.State = "interrupted"
		}
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
	return control, err
}

func (s *Store) Transfer(id string) (domain.TransferRecord, bool) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	if s.Transfers == nil {
		return domain.TransferRecord{}, false
	}
	r, ok := s.Transfers.Records[id]
	return r, ok
}

func (s *Store) TransferLedger() *domain.TransferState {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	return domain.CopyTransfers(s.Transfers)
}

func (s *Store) TransferBudget() int64 { return s.TransferLedger().Budget }

// CreateTransfer commits the immutable intent before accepting or offering bytes.
func (s *Store) CreateTransfer(r domain.TransferRecord) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		if old, ok := d.Transfers.Records[r.Descriptor.ID]; ok {
			if old.Descriptor != r.Descriptor || old.Owner != r.Owner || old.Peer != r.Peer || old.Direction != r.Direction {
				return false, fmt.Errorf("transfer identity conflict")
			}
			return false, nil
		}
		// Reserve a terminal slot for every admitted job, so cancellation itself
		// can never fail merely because other jobs completed first.
		if len(d.Transfers.Records) >= domain.TransferTerminalLimit {
			return false, fmt.Errorf("transfer protection ledger is full; no records were removed")
		}
		if r.State != "interrupted" || r.SenderControl != (domain.TransferControl{}) || r.RecipientControl != (domain.TransferControl{}) || r.ConfirmedLocalCounter != "" {
			return false, fmt.Errorf("invalid initial transfer state")
		}
		r.HistoryEpoch = d.Clear.Epoch
		r.HistoryThrough = d.Clear.Cleared[r.Peer]
		d.Transfers.Records[r.Descriptor.ID] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func (s *Store) SetTransferBudget(bytes int64) error {
	if bytes < 0 {
		return fmt.Errorf("invalid resume budget")
	}
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		if d.Transfers.Budget == bytes {
			return false, nil
		}
		d.Transfers.Budget = bytes
		return true, nil
	}, func(*historySnapshot) {})
}

// Lifecycle changes and controls share historyTransaction serialization. A late
// transport worker cannot override a terminal decision or another user's pause.
func (s *Store) SetTransferState(id, state, detail string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok {
			return false, fmt.Errorf("unknown transfer")
		}
		if r.Terminal() {
			return false, fmt.Errorf("transfer is already %s", r.State)
		}
		if state != "active" && state != "interrupted" && state != "needs-review" && state != "publishing" && state != "completed" {
			return false, fmt.Errorf("invalid transfer transition")
		}
		if state == "completed" && r.Direction != "send" {
			return false, fmt.Errorf("only a sender receipt can complete this transfer")
		}
		if state == "active" && (r.Paused() || r.State == "publishing" || r.HistoryEpoch != d.Clear.Epoch || r.HistoryThrough != d.Clear.Cleared[r.Peer]) {
			return false, fmt.Errorf("transfer is paused or its history scope changed")
		}
		if len(detail) > 512 {
			detail = detail[:512]
		}
		if r.State == state && r.Error == detail {
			return false, nil
		}
		r.State = state
		r.Error = detail
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func (s *Store) MarkTransferPublishing(id string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok || r.Direction != "receive" || r.Terminal() || r.Paused() || r.State != "active" {
			return false, fmt.Errorf("transfer cannot be published")
		}
		r.State = "publishing"
		r.PublishIntent = true
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func (s *Store) CommitIncomingTransfer(peer string, m *domain.MessagePayload, id string) error {
	if m == nil || m.FileAttachment == nil {
		return fmt.Errorf("invalid completed file message")
	}
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok || r.Direction != "receive" || r.State != "publishing" || !r.PublishIntent || r.Descriptor.File != *m.FileAttachment || r.Descriptor.MessageID != m.ID || r.Descriptor.Conversation == "" {
			return false, fmt.Errorf("transfer publication intent mismatch")
		}
		if r.Descriptor.Sender != m.AuthenticatedDeviceID || r.Descriptor.Recipient != m.TargetDeviceID || r.Peer != peer || r.HistoryEpoch != d.Clear.Epoch || r.HistoryThrough != d.Clear.Cleared[peer] {
			return false, fmt.Errorf("transfer identity or clear scope changed")
		}
		if d.DeletedMessages[peer][m.ID] > 0 {
			return false, fmt.Errorf("message was removed before transfer completed")
		}
		for _, old := range d.Messages[peer] {
			if old != nil && old.ID == m.ID {
				if old.FileAttachment != nil && *old.FileAttachment == *m.FileAttachment {
					r.State = "completed"
					d.Transfers.Records[id] = r
					return true, nil
				}
				return false, fmt.Errorf("message occurrence conflicts")
			}
		}
		if d.Messages[peer] == nil {
			d.Messages[peer] = []*domain.MessagePayload{}
		}
		if !allocateSnapshotInstance(d.Clear, peer, m.ID) {
			return false, fmt.Errorf("history instance allocation failed")
		}
		d.Messages[peer] = append(d.Messages[peer], cloneMessage(m))
		r.State = "completed"
		d.Transfers.Records[id] = r
		return true, nil
	}, func(d *historySnapshot) { s.Messages = d.Messages; s.Transfers = d.Transfers })
	if err == nil {
		_ = s.cleanupCompletedTransfer(id)
	}
	return err
}
