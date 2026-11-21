package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) senderCheckpointPath(id string) (string, error) {
	_, path, err := s.transferPaths(id)
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(path), id+".sender.json"), nil
}

// SaveConfirmedTransferProgress persists only the latest receiver-confirmed
// source prefix. It never writes chat history for every chunk.
func (s *Store) SaveConfirmedTransferProgress(id string, offset int64, prefix string) error {
	r, ok := s.Transfer(id)
	if !ok || r.Direction != "send" || r.Terminal() || offset < 0 || offset > r.Descriptor.File.Size || !domain.ClearHex(prefix, 32) {
		return fmt.Errorf("invalid confirmed transfer progress")
	}
	path, err := s.senderCheckpointPath(id)
	if err != nil {
		return err
	}
	var old transferCheckpoint
	old, err = readTransferCheckpoint(path)
	if os.IsNotExist(err) {
		empty := sha256.Sum256(nil)
		generation, genErr := domain.ClearID()
		if genErr != nil {
			return genErr
		}
		old = transferCheckpoint{Version: 1, Descriptor: r.Descriptor.Digest(), Offset: "0", Prefix: hex.EncodeToString(empty[:]), Generation: generation}
	} else if err != nil {
		return fmt.Errorf("preserve invalid sender checkpoint for recovery: %w", err)
	}
	if old.Descriptor != r.Descriptor.Digest() {
		return fmt.Errorf("sender checkpoint identity conflict")
	}
	current, err := domain.DecimalBytes(old.Offset)
	if err != nil || offset < current {
		return fmt.Errorf("sender checkpoint cannot move backwards")
	}
	if offset == current && prefix != old.Prefix {
		return fmt.Errorf("sender checkpoint conflicts at saved offset")
	}
	old.Offset, old.Prefix = fmt.Sprint(offset), prefix
	return s.writeTransferCheckpoint(id, path, old)
}

func (s *Store) ConfirmTransferControl(id, actor, counter string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok {
			return false, fmt.Errorf("transfer not found")
		}
		local := r.SenderControl
		if actor == r.Descriptor.Recipient {
			local = r.RecipientControl
		} else if actor != r.Descriptor.Sender {
			return false, fmt.Errorf("not a transfer participant")
		}
		want, err := domain.ClearSequence(local.Counter)
		got, parseErr := domain.ClearSequence(counter)
		if err != nil || parseErr != nil || got != want || local.Operation == "" {
			return false, fmt.Errorf("control confirmation does not match local intent")
		}
		if r.ConfirmedLocalCounter == counter {
			return false, nil
		}
		r.ConfirmedLocalCounter = counter
		r.ControlError = ""
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func (s *Store) ResumableTransferViews(conversation string) []domain.TransferView {
	ledger := s.TransferLedger()
	rows := make([]domain.TransferView, 0)
	for _, r := range ledger.Records {
		if r.Peer != conversation {
			continue
		}
		view := domain.TransferView{ID: r.Descriptor.ID, MessageID: r.Descriptor.MessageID, ConversationID: r.Peer, Direction: r.Direction, State: r.State, FileName: r.Descriptor.File.Name, TotalBytes: r.Descriptor.File.Size, Error: r.Error}
		local := r.SenderControl
		if r.Direction == "receive" {
			local = r.RecipientControl
		}
		view.ControlAction = local.Action
		view.ControlConfirmed = local.Counter != "" && r.ConfirmedLocalCounter == local.Counter
		view.Paused = r.Paused()
		if local.Counter != "" {
			switch {
			case view.ControlConfirmed:
				view.ControlStatus = "confirmed"
			case r.ControlError != "":
				view.ControlStatus = "not-confirmed"
			default:
				view.ControlStatus = "pending"
			}
		}
		if offset, _, err := s.confirmedProgress(r); err == nil {
			view.ConfirmedBytes = offset
		}
		if r.State == "completed" {
			view.ConfirmedBytes = r.Descriptor.File.Size
		}
		rows = append(rows, view)
	}
	return rows
}

func (s *Store) SetTransferControlError(id, actor, counter, detail string) error {
	return s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok {
			return false, fmt.Errorf("transfer not found")
		}
		local := r.SenderControl
		if actor == r.Descriptor.Recipient {
			local = r.RecipientControl
		} else if actor != r.Descriptor.Sender {
			return false, fmt.Errorf("not a transfer participant")
		}
		if local.Counter != counter || local.Counter == "" || r.ConfirmedLocalCounter == local.Counter {
			return false, fmt.Errorf("control is not awaiting confirmation")
		}
		if len(detail) > 512 {
			detail = detail[:512]
		}
		if r.ControlError == detail {
			return false, nil
		}
		r.ControlError = detail
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
}

func (s *Store) confirmedProgress(r domain.TransferRecord) (int64, string, error) {
	var path string
	var err error
	if r.Direction == "send" {
		path, err = s.senderCheckpointPath(r.Descriptor.ID)
	} else {
		_, path, err = s.transferPaths(r.Descriptor.ID)
	}
	if err != nil {
		return 0, "", err
	}
	c, err := readTransferCheckpoint(path)
	if os.IsNotExist(err) && r.Direction == "send" {
		empty := sha256.Sum256(nil)
		return 0, hex.EncodeToString(empty[:]), nil
	}
	if err != nil || c.Descriptor != r.Descriptor.Digest() {
		return 0, "", fmt.Errorf("invalid transfer progress")
	}
	n, err := domain.DecimalBytes(c.Offset)
	if err != nil || n > r.Descriptor.File.Size {
		return 0, "", fmt.Errorf("invalid transfer progress")
	}
	return n, c.Prefix, nil
}

func (s *Store) CompletedTransferReceipt(id string, wire domain.MessagePayload, peer string) bool {
	r, ok := s.Transfer(id)
	if !ok || r.Direction != "receive" || r.State != "completed" || r.Peer != peer || wire.FileAttachment == nil || r.Descriptor.File != *wire.FileAttachment {
		return false
	}
	s.Mu.RLock()
	found := false
	if r.Descriptor.GroupRevision == "" {
		for _, message := range s.Messages[peer] {
			if message != nil && message.ID == r.Descriptor.MessageID && message.TransferID == id && message.FileAttachment != nil && *message.FileAttachment == r.Descriptor.File {
				found = true
				break
			}
		}
	} else if group, exists := s.Groups[r.Descriptor.Conversation]; exists && group.Group.Revision == mustSequence(r.Descriptor.GroupRevision) && domain.GroupState(group) == "active" && !group.Hidden && !group.PendingApproval && groupHasDevice(group.Group, r.Descriptor.Sender) && groupHasDevice(group.Group, r.Descriptor.Recipient) {
		for _, message := range group.Messages {
			if message.ID == r.Descriptor.MessageID && message.FileAttachment != nil && *message.FileAttachment == r.Descriptor.File {
				found = true
				break
			}
		}
	}
	s.Mu.RUnlock()
	if !found {
		return false
	}
	file, handle, err := s.OpenAttachment(r.Descriptor.File.ID)
	if err != nil {
		return false
	}
	_ = handle.Close()
	valid := file == r.Descriptor.File
	if valid {
		_ = s.cleanupCompletedTransfer(id)
	}
	return valid
}

func mustSequence(value string) uint64 {
	n, _ := domain.ClearSequence(value)
	return n
}
