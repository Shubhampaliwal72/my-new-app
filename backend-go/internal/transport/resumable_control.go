package transport

import (
	"fmt"
	"net"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func (t *Service) receiveTransferControl(conn net.Conn, frame protocol.TransferFrame, remote string, ctx domain.ClearContext, store resumableFileRepository) error {
	if frame.Control == nil || frame.Descriptor == nil || !domain.ClearHex(frame.Nonce, 16) {
		return fmt.Errorf("invalid transfer control")
	}
	r, ok := store.Transfer(frame.ID)
	if !ok || r.Descriptor != *frame.Descriptor || r.Descriptor.Pairing != ctx.Pairing || r.Remote() != remote {
		return fmt.Errorf("transfer control identity mismatch")
	}
	result := ""
	if err := t.Security.AuthorizeFile(ctx, func() error {
		var err error
		result, err = store.ApplyTransferControl(frame.ID, remote, *frame.Control)
		return err
	}); err != nil {
		return err
	}
	if result != "applied" && result != "already-applied" {
		return fmt.Errorf("remote transfer control is %s and was not applied", result)
	}
	if frame.Control.Action == "resume" {
		t.enqueueSavedTransfer(r)
	}
	return protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "CONFIRMED", ID: frame.ID, Nonce: frame.Nonce, Control: frame.Control})
}

func (t *Service) enqueueSavedTransfer(record domain.TransferRecord) bool {
	found := t.savedTransferMessage(record)
	return found != nil && t.EnqueueMessage(found, nil)
}

func (t *Service) savedTransferMessage(record domain.TransferRecord) *domain.MessagePayload {
	state := t.Store.View()
	state.Mu.RLock()
	var found *domain.MessagePayload
	if record.Descriptor.GroupRevision != "" {
		if group, ok := state.Groups[record.Descriptor.Conversation]; ok {
			for _, message := range group.Outbox {
				if message != nil && message.TransferID == record.Descriptor.ID {
					found = domain.CopyGroupPayload(message)
					break
				}
			}
		}
	} else {
		for _, message := range state.Messages[record.Peer] {
			if message != nil && message.TransferID == record.Descriptor.ID {
				found = cloneTransferMessage(message)
				break
			}
		}
	}
	state.Mu.RUnlock()
	return found
}

func cloneTransferMessage(message *domain.MessagePayload) *domain.MessagePayload {
	copy := *message
	if message.FileAttachment != nil {
		file := *message.FileAttachment
		copy.FileAttachment = &file
	}
	return &copy
}
