package transport

import (
	"bufio"
	"fmt"
	"net"
	"time"

	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

type resumableFileRepository interface {
	domain.AttachmentRepository
	Transfer(string) (domain.TransferRecord, bool)
	CreateTransfer(domain.TransferRecord) error
	ResumeTransfer(string) error
	OpenTransferReceive(string) (domain.TransferCheckpoint, error)
	MarkTransferPublishing(string) error
	SetTransferState(string, string, string) error
	OfferWholeFileCompatibility(string) error
	TouchTransferAttempt(string) error
	ApplyTransferControl(string, string, domain.TransferControl) (string, error)
	TransferControl(string, string, string) (domain.TransferControl, error)
	SaveConfirmedTransferProgress(string, int64, string) error
	ConfirmTransferControl(string, string, string) error
	SetTransferControlError(string, string, string, string) error
	CompletedTransferReceipt(string, domain.MessagePayload, string) bool
	CheckAttachmentSize(int64) error
	CommitIncomingTransfer(string, *domain.MessagePayload, string) error
	PublishTransferAttachment(string) (domain.FileAttachment, error)
	CompleteGroupTransfer(string, domain.MessagePayload) error
}

func (t *Service) resumableStore() (resumableFileRepository, error) {
	s, ok := t.Store.(resumableFileRepository)
	if !ok {
		return nil, fmt.Errorf("resumable file storage unavailable")
	}
	return s, nil
}

// HandleResumableFile is called only after FileProtocol TLS 1.3 and mutual
// pinned-device readiness. The security manager closes the guarded connection
// after this bounded, single-transfer stream ends.
func (t *Service) HandleResumableFile(conn net.Conn, remoteID string) error {
	if t.Security == nil {
		return fmt.Errorf("paired device identity required")
	}
	store, err := t.resumableStore()
	if err != nil {
		return err
	}
	ctx, err := t.Security.FileContext(remoteID)
	if err != nil {
		return err
	}
	_ = conn.SetDeadline(time.Now().Add(fileDeadline))
	reader := bufio.NewReader(conn)
	remoteIP := remoteHost(conn)
	frame, err := protocol.ReadTransferFrame(reader)
	if err != nil {
		return err
	}
	if frame.Kind == "CONTROL" {
		return t.receiveTransferControl(conn, frame, remoteID, ctx, store)
	}
	if frame.Kind != "OPEN" || frame.Descriptor == nil || frame.Message == nil || !domain.ClearHex(frame.Nonce, 16) {
		return fmt.Errorf("invalid resumable OPEN")
	}
	desc, wire := *frame.Descriptor, *frame.Message
	if err = desc.Validate(); err != nil {
		return err
	}
	if err = t.Security.CheckIncoming(conn, &wire); err != nil {
		return err
	}
	messageID := wire.ID
	if wire.GroupEnvelope != nil && wire.GroupEnvelope.Message != nil {
		messageID = wire.GroupEnvelope.Message.ID
	}
	validOfferType := wire.Type == "FILE" && desc.GroupRevision == "" || wire.Type == "PROBE" && wire.Body == domain.GroupOffer && desc.GroupRevision != ""
	if desc.ID != frame.ID || desc.Sender != remoteID || desc.Recipient != t.Security.Identity.ID || desc.Pairing != ctx.Pairing || wire.TransferID != desc.ID || wire.TransferOccurrence != desc.Occurrence || messageID != desc.MessageID || wire.DeviceID != remoteID || wire.TargetDeviceID != t.Security.Identity.ID || wire.PairingID != ctx.Pairing || wire.FileAttachment == nil || *wire.FileAttachment != desc.File || wire.ProtocolVersion != protocol.Version || !validOfferType {
		return fmt.Errorf("resumable transfer identity mismatch")
	}
	peer := ctx.Peer
	if desc.GroupRevision != "" {
		if wire.GroupEnvelope == nil || wire.GroupEnvelope.GroupID != desc.Conversation {
			return fmt.Errorf("group transfer scope mismatch")
		}
		validator, ok := t.Controls.(interface {
			ValidateGroupAttachment(domain.MessagePayload, string) error
		})
		if !ok {
			return fmt.Errorf("group file validation unavailable")
		}
		if err = validator.ValidateGroupAttachment(wire, remoteIP); err != nil {
			return err
		}
		if wire.GroupEnvelope.Revision == 0 || fmt.Sprint(wire.GroupEnvelope.Revision) != desc.GroupRevision {
			return fmt.Errorf("group revision changed")
		}
		peer = "group:" + desc.Conversation
	} else {
		if wire.GroupEnvelope != nil || desc.Conversation != domain.DirectPinConversation(remoteID, t.Security.Identity.ID) {
			return fmt.Errorf("direct transfer scope mismatch")
		}
	}
	record := domain.TransferRecord{Descriptor: desc, Owner: desc.Recipient, Peer: peer, Direction: "receive", State: "interrupted"}
	if old, ok := store.Transfer(desc.ID); ok {
		if old.Descriptor != desc || old.Owner != record.Owner || old.Peer != peer || old.Direction != "receive" {
			return fmt.Errorf("transfer belongs to another scope")
		}
		if old.State == "completed" {
			if !store.CompletedTransferReceipt(desc.ID, wire, peer) {
				return fmt.Errorf("completed transfer receipt no longer matches saved history")
			}
			return protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "DELIVERED", ID: desc.ID, Nonce: frame.Nonce, Offset: fmt.Sprint(desc.File.Size), Prefix: desc.File.SHA256})
		}
		if old.Terminal() {
			return fmt.Errorf("cancelled transfer cannot be revived")
		}
	} else {
		if err = store.CheckAttachmentSize(desc.File.Size); err != nil {
			return err
		}
		if err = store.CreateTransfer(record); err != nil {
			return err
		}
	}
	if err = t.Security.AuthorizeFile(ctx, func() error { return store.ResumeTransfer(desc.ID) }); err != nil {
		return err
	}
	checkpoint, err := store.OpenTransferReceive(desc.ID)
	if err != nil {
		_ = store.SetTransferState(desc.ID, "needs-review", err.Error())
		return err
	}
	defer checkpoint.Close()
	offset, prefix := checkpoint.Progress()
	if err = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "STATUS", ID: desc.ID, Nonce: frame.Nonce, Offset: fmt.Sprint(offset), Prefix: prefix}); err != nil {
		return err
	}
	defer func() { _ = store.SetTransferState(desc.ID, "interrupted", "") }()
	for {
		_ = conn.SetReadDeadline(time.Now().Add(fileDeadline))
		next, e := protocol.ReadTransferFrame(reader)
		if e != nil {
			return e
		}
		if next.ID != desc.ID {
			return fmt.Errorf("transfer frame ID changed")
		}
		switch next.Kind {
		case "CHUNK":
			n, parseErr := domain.DecimalBytes(next.Offset)
			if parseErr != nil || next.Length < 1 || next.Length > domain.TransferChunkSize {
				return fmt.Errorf("invalid chunk range")
			}
			b, e := protocol.ReadTransferChunk(reader, next.Length)
			if e != nil {
				return e
			}
			if desc.GroupRevision != "" {
				validator := t.Controls.(interface {
					ValidateGroupAttachment(domain.MessagePayload, string) error
				})
				if e = validator.ValidateGroupAttachment(wire, remoteIP); e != nil {
					return e
				}
			}
			if e = t.Security.AuthorizeFile(ctx, func() error { return checkpoint.WriteChunk(n, b, next.SHA256) }); e != nil {
				return e
			}
			committed, hash := checkpoint.Progress()
			_ = conn.SetWriteDeadline(time.Now().Add(fileDeadline))
			if e = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "CHECKPOINT", ID: desc.ID, Nonce: frame.Nonce, Offset: fmt.Sprint(committed), Prefix: hash}); e != nil {
				return e
			}
		case "FINISH":
			committed, prefix := checkpoint.Progress()
			if committed != desc.File.Size || prefix != desc.File.SHA256 {
				return fmt.Errorf("transfer is incomplete or its full checksum differs")
			}
			if e = t.Security.AuthorizeFile(ctx, func() error { return store.MarkTransferPublishing(desc.ID) }); e != nil {
				return e
			}
			if e = checkpoint.Close(); e != nil {
				return e
			}
			file, e := store.PublishTransferAttachment(desc.ID)
			if e != nil {
				return e
			}
			wire.FileAttachment = &file
			wire.Body = file.Name
			wire.Type = "FILE"
			if desc.GroupRevision != "" {
				receiver, ok := t.Controls.(domain.GroupReceiver)
				if !ok {
					return fmt.Errorf("group receiver unavailable")
				}
				local, _, _ := net.SplitHostPort(conn.LocalAddr().String())
				if e = receiver.ReceiveGroupEnvelope(wire, remoteIP, local); e != nil {
					return e
				}
				if e = store.CompleteGroupTransfer(desc.ID, wire); e != nil {
					return e
				}
			} else {
				if t.Receiver == nil {
					return fmt.Errorf("message receiver unavailable")
				}
				message, ok := t.Receiver.(interface {
					CommitTransferMessage(domain.MessagePayload, string, *domain.Peer, *diagnostics.Trace, string) (domain.MessagePayload, bool, error)
				})
				if !ok {
					return fmt.Errorf("durable message receiver unavailable")
				}
				self := t.Store.GetSelfPeer()
				trace := t.Diagnostics.TraceFor(wire)
				stored, _, e := message.CommitTransferMessage(wire, remoteHost(conn), self, trace, desc.ID)
				if e != nil {
					return e
				}
				wire = stored
			}
			_ = conn.SetWriteDeadline(time.Now().Add(fileDeadline))
			if e = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "DELIVERED", ID: desc.ID, Nonce: frame.Nonce, Offset: fmt.Sprint(committed), Prefix: prefix}); e != nil {
				return e
			}
			return nil
		default:
			return fmt.Errorf("unexpected transfer frame")
		}
	}
}

func remoteHost(c net.Conn) string {
	h, _, e := net.SplitHostPort(c.RemoteAddr().String())
	if e != nil {
		return ""
	}
	return h
}
