package transport

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net"

	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func (t *Service) sendResumableAttachment(address string, wire domain.MessagePayload, trace *diagnostics.Trace) error {
	if t.Security == nil || wire.TransferID == "" || wire.FileAttachment == nil {
		return fmt.Errorf("resumable file identity unavailable")
	}
	store, err := t.resumableStore()
	if err != nil {
		return err
	}
	r, ok := store.Transfer(wire.TransferID)
	messageID := wire.ID
	if wire.GroupEnvelope != nil && wire.GroupEnvelope.Message != nil {
		messageID = wire.GroupEnvelope.Message.ID
	}
	if !ok || r.Descriptor.MessageID != messageID || r.Descriptor.Sender != t.Security.Identity.ID || r.Descriptor.Recipient != wire.TargetDeviceID {
		return fmt.Errorf("saved transfer binding is unavailable")
	}
	completed := false
	preserveCompatibilityChoice := false
	defer func() {
		if !completed && !preserveCompatibilityChoice {
			_ = store.SetTransferState(wire.TransferID, "interrupted", "")
		}
	}()
	meta, source, err := t.Files.OpenAttachment(wire.FileAttachment.ID)
	if err != nil {
		return err
	}
	defer source.Close()
	file, ok := source.(interface {
		io.Reader
		io.ReaderAt
		io.Seeker
	})
	if !ok {
		return fmt.Errorf("resumable source is not seekable")
	}
	if meta != r.Descriptor.File {
		return fmt.Errorf("selected file metadata changed")
	}
	h := sha256.New()
	if _, err = io.Copy(h, source); err != nil {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != meta.SHA256 {
		return fmt.Errorf("selected file contents changed")
	}
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		return err
	}
	ctx, err := t.Security.FileContext(wire.TargetDeviceID)
	if err != nil {
		return err
	}
	if ctx.Pairing != r.Descriptor.Pairing {
		return fmt.Errorf("saved transfer pairing changed")
	}
	if err = store.TouchTransferAttempt(wire.TransferID); err != nil {
		return err
	}
	conn, err := t.Security.OpenFileConnection(wire.TargetDeviceID, address, config.PoolDialTimeout)
	if err != nil {
		if domain.DeliveryErrorCode(err) == "FILE_PROTOCOL_UNSUPPORTED" {
			if offerErr := store.OfferWholeFileCompatibility(wire.TransferID); offerErr == nil {
				preserveCompatibilityChoice = true
			}
		}
		return err
	}
	defer conn.Close()
	if tcp, ok := conn.(*net.TCPConn); ok {
		_ = tcp.SetNoDelay(true)
	}
	nonce, err := domain.ClearID()
	if err != nil {
		return err
	}
	wire.ProtocolVersion = protocol.Version
	if err = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "OPEN", ID: r.Descriptor.ID, Nonce: nonce, Descriptor: &r.Descriptor, Message: &wire}); err != nil {
		return err
	}
	reader := bufio.NewReader(conn)
	status, err := protocol.ReadTransferFrame(reader)
	if err != nil {
		return err
	}
	if status.Kind != "STATUS" || status.ID != r.Descriptor.ID || status.Nonce != nonce {
		return fmt.Errorf("invalid transfer status")
	}
	offset, err := domain.DecimalBytes(status.Offset)
	if err != nil || offset > meta.Size {
		return fmt.Errorf("invalid receiver checkpoint")
	}
	h = sha256.New()
	if _, err = io.CopyN(h, file, offset); err != nil && offset != 0 {
		return err
	}
	if hex.EncodeToString(h.Sum(nil)) != status.Prefix {
		return fmt.Errorf("receiver checkpoint does not match the selected file")
	}
	if err = store.SaveConfirmedTransferProgress(wire.TransferID, offset, status.Prefix); err != nil {
		return err
	}
	buf := make([]byte, domain.TransferChunkSize)
	for offset < meta.Size {
		current, exists := store.Transfer(wire.TransferID)
		if !exists || current.Terminal() || current.Paused() {
			return fmt.Errorf("transfer paused or cancelled")
		}
		// Revalidate the approved pairing generation for every durable chunk.
		// A connection that outlives a block, reset, or re-pair must not keep
		// advancing the old transfer merely because its TLS session is open.
		if e := t.Security.AuthorizeFile(ctx, func() error { return nil }); e != nil {
			return e
		}
		want := int64(len(buf))
		if want > meta.Size-offset {
			want = meta.Size - offset
		}
		n, e := file.ReadAt(buf[:want], offset)
		if e != nil && e != io.EOF {
			return e
		}
		if int64(n) != want {
			return io.ErrUnexpectedEOF
		}
		chunk := buf[:n]
		sum := sha256.Sum256(chunk)
		if e = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "CHUNK", ID: r.Descriptor.ID, Nonce: nonce, Offset: fmt.Sprint(offset), Length: n, SHA256: hex.EncodeToString(sum[:])}); e != nil {
			return e
		}
		if e = protocol.WriteTransferChunk(conn, chunk); e != nil {
			return e
		}
		ack, e := protocol.ReadTransferFrame(reader)
		if e != nil {
			return e
		}
		if ack.Kind != "CHECKPOINT" || ack.ID != r.Descriptor.ID || ack.Nonce != nonce {
			return fmt.Errorf("receiver did not confirm checkpoint")
		}
		next, e := domain.DecimalBytes(ack.Offset)
		if e != nil || next != offset+want {
			return fmt.Errorf("receiver checkpoint moved unexpectedly")
		}
		h = sha256.New()
		if _, e = io.CopyN(h, file, next); e != nil {
			return e
		}
		if hex.EncodeToString(h.Sum(nil)) != ack.Prefix {
			return fmt.Errorf("receiver checkpoint hash differs")
		}
		offset = next
		if e = store.SaveConfirmedTransferProgress(wire.TransferID, offset, ack.Prefix); e != nil {
			return e
		}
	}
	if err = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "FINISH", ID: r.Descriptor.ID, Nonce: nonce}); err != nil {
		return err
	}
	reply, err := protocol.ReadTransferFrame(reader)
	if err != nil {
		return err
	}
	if reply.Kind != "DELIVERED" || reply.ID != r.Descriptor.ID || reply.Nonce != nonce || reply.Prefix != meta.SHA256 {
		return fmt.Errorf("receiver did not confirm completed delivery")
	}
	if err = store.SetTransferState(wire.TransferID, "completed", ""); err != nil {
		return err
	}
	completed = true
	return nil
}

// ControlTransfer records local intent before sending it to the paired device.
// A failed reply leaves an explicit unconfirmed state in the durable record.
func (t *Service) ControlTransfer(id, conversation, action string) (resultErr error) {
	store, err := t.resumableStore()
	if err != nil {
		return err
	}
	if t.Security == nil {
		return fmt.Errorf("paired device identity required")
	}
	record, ok := store.Transfer(id)
	if !ok || record.Peer != conversation {
		return fmt.Errorf("transfer not found in this conversation")
	}
	actor := t.Security.Identity.ID
	control, err := store.TransferControl(id, actor, action)
	if err != nil {
		return err
	}
	defer func() {
		if resultErr != nil {
			_ = store.SetTransferControlError(id, actor, control.Counter, resultErr.Error())
		}
	}()
	remote := record.Descriptor.Sender
	if actor == remote {
		remote = record.Descriptor.Recipient
	}
	ctx, err := t.Security.FileContext(remote)
	if err != nil {
		return err
	}
	_, address, err := t.ResolveTargetPeer(ctx.Peer)
	if err != nil {
		return err
	}
	conn, err := t.Security.OpenFileConnection(remote, address, config.PoolDialTimeout)
	if err != nil {
		return err
	}
	defer conn.Close()
	nonce, err := domain.ClearID()
	if err != nil {
		return err
	}
	if err = protocol.WriteTransferFrame(conn, protocol.TransferFrame{Kind: "CONTROL", ID: id, Nonce: nonce, Descriptor: &record.Descriptor, Control: &control}); err != nil {
		return err
	}
	ack, err := protocol.ReadTransferFrame(bufio.NewReader(conn))
	if err != nil {
		return err
	}
	if ack.Kind != "CONFIRMED" || ack.ID != id || ack.Nonce != nonce || ack.Control == nil || *ack.Control != control {
		return fmt.Errorf("remote device did not confirm transfer control")
	}
	if err = store.ConfirmTransferControl(id, actor, control.Counter); err != nil {
		return err
	}
	if action == "resume" && record.Direction == "send" {
		t.enqueueSavedTransfer(record)
	}
	return nil
}
