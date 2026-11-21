package transport

import (
	"bufio"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"io"
	"net"
	"time"
)

const fileDeadline = 60 * time.Second

// File bytes use a dedicated connection, never the message/heartbeat pool.
// A PROBE/READY exchange prevents sending binary bytes to older text-only peers.
func (t *Service) sendAttachment(address string, wire domain.MessagePayload, trace *diagnostics.Trace) error {
	if wire.TransferID != "" {
		if records, ok := t.Store.(interface {
			Transfer(string) (domain.TransferRecord, bool)
			TouchTransferAttempt(string) error
			SetTransferState(string, string, string) error
		}); ok {
			if record, found := records.Transfer(wire.TransferID); found && record.Mode == "from-beginning" {
				legacy := wire
				if wire.GroupEnvelope == nil {
					legacy.TransferID = ""
					legacy.TransferOccurrence = ""
				}
				if err := t.sendWholeFileAttachment(address, legacy, trace); err != nil {
					return err
				}
				return records.SetTransferState(wire.TransferID, "completed", "")
			}
		}
		return t.sendResumableAttachment(address, wire, trace)
	}
	return t.sendWholeFileAttachment(address, wire, trace)
}

func (t *Service) sendWholeFileAttachment(address string, wire domain.MessagePayload, trace *diagnostics.Trace) error {
	if t.Files == nil {
		return fmt.Errorf("file storage unavailable")
	}
	meta, file, err := t.Files.OpenAttachment(wire.FileAttachment.ID)
	if err != nil {
		return err
	}
	defer file.Close()
	if meta.SHA256 != wire.FileAttachment.SHA256 || meta.Size != wire.FileAttachment.Size {
		return fmt.Errorf("file metadata changed")
	}
	conn, err := t.dial(wire.TargetPeerID, address, config.PoolDialTimeout)
	if err != nil {
		return err
	}
	defer conn.Close()
	if tcp, ok := conn.(*net.TCPConn); ok {
		tcp.SetNoDelay(true)
	}
	_ = conn.SetDeadline(time.Now().Add(fileDeadline))
	trace.Attempt(address, false)
	trace.SocketAddresses(conn)
	wire.Type = "PROBE"
	wire.Body = domain.FileOffer
	if wire.GroupEnvelope != nil {
		wire.Body = domain.GroupFileOffer
	}
	frame, err := protocol.EncodeFrame(wire)
	if err != nil {
		return err
	}
	if _, err = conn.Write(frame); err != nil {
		return err
	}
	reader := bufio.NewReader(conn)
	line, err := protocol.ReadFrame(reader)
	if err != nil {
		return fmt.Errorf("the other PC did not accept this file; check its storage, active transfers and pairing, then retry: %w", err)
	}
	if err = protocol.ValidateACK(line, wire.ID, "READY"); err != nil {
		return domain.FileUnsupportedError{}
	}
	if _, err = io.CopyN(fileActivityWriter{conn}, file, meta.Size); err != nil {
		return err
	}
	trace.Mark("file_written", "streamed file bytes; awaiting receiver checksum/storage ACK")
	_ = conn.SetReadDeadline(time.Now().Add(fileDeadline))
	line, err = protocol.ReadFrame(reader)
	if err != nil {
		return err
	}
	if err = protocol.ValidateACK(line, wire.ID, "DELIVERED"); err != nil {
		return err
	}
	trace.Mark("ack_received", "file checksum and receiver storage acknowledged")
	return nil
}

func (t *Service) receiveAttachment(conn net.Conn, reader *bufio.Reader, msg domain.MessagePayload, remoteIP string, self *domain.Peer, trace *diagnostics.Trace) error {
	if t.Files == nil || msg.FileAttachment == nil || msg.ID == "" || msg.ProtocolVersion != protocol.Version {
		return fmt.Errorf("file sharing unavailable")
	}
	if (msg.Body == domain.GroupFileOffer) != (msg.GroupEnvelope != nil) {
		return fmt.Errorf("file offer type does not match its conversation")
	}
	meta := *msg.FileAttachment
	if err := meta.Validate(); err != nil {
		return err
	}
	if meta.SHA256 == "" {
		return fmt.Errorf("file checksum required")
	}
	if msg.GroupEnvelope != nil {
		validator, ok := t.Controls.(interface {
			ValidateGroupAttachment(domain.MessagePayload, string) error
		})
		if !ok {
			return fmt.Errorf("group files are unavailable")
		}
		if err := validator.ValidateGroupAttachment(msg, remoteIP); err != nil {
			return err
		}
	}
	resources, ok := t.Store.(domain.FileResourceStore)
	if !ok {
		return fmt.Errorf("file resource protection unavailable")
	}
	owner := msg.AuthenticatedDeviceID
	if t.Security != nil && owner == "" {
		return fmt.Errorf("authenticated file sender required")
	}
	if owner == "" {
		owner = "fixture:" + remoteIP
	}
	job, err := resources.BeginFileJob(owner)
	if err != nil {
		return err
	}
	defer job.Close()
	if err := job.Prepare(meta.Size); err != nil {
		return err
	}
	conversation := msg.AuthenticatedConversation
	if msg.GroupEnvelope != nil {
		conversation = "group:" + msg.GroupEnvelope.GroupID
	} else if conversation == "" {
		if t.Learner != nil {
			conversation = t.Learner.LearnTCP(remoteIP, msg)
		}
		if conversation == "" {
			conversation = fmt.Sprintf("%s:%d", remoteIP, msg.TCPPort)
		}
	}
	active, err := t.registerInboundFile(conn, msg, conversation)
	if err != nil {
		return fmt.Errorf("could not start incoming transfer tracking: %w", err)
	}
	defer t.unregisterInboundFile(active)
	_ = conn.SetDeadline(time.Now().Add(fileDeadline))
	if _, err := conn.Write(protocol.ACK(msg.ID, "READY")); err != nil {
		return err
	}
	saved, err := t.Files.SaveAttachment(meta, job.Reader(io.LimitReader(inboundProgressReader{reader: fileActivityReader{conn, reader}, active: active}, meta.Size)))
	if err != nil {
		return err
	}
	msg.Type = "FILE"
	msg.Body = saved.Name
	msg.FileAttachment = &saved
	_ = conn.SetWriteDeadline(time.Now().Add(fileDeadline))
	if msg.GroupEnvelope != nil {
		handler, ok := t.Controls.(domain.GroupReceiver)
		if !ok {
			return fmt.Errorf("groups unavailable")
		}
		localIP, _, _ := net.SplitHostPort(conn.LocalAddr().String())
		if err := handler.ReceiveGroupEnvelope(msg, remoteIP, localIP); err != nil {
			return err
		}
		_, err = conn.Write(protocol.ACK(msg.ID, "DELIVERED"))
		return err
	}
	stored, inserted := t.Receiver.StoreIncoming(msg, remoteIP, self, trace)
	_, ackErr := conn.Write(protocol.ACK(msg.ID, "DELIVERED"))
	trace.Mark("file_stored", "checksum validated and file stored before delivery ACK")
	if inserted {
		t.Receiver.PublishIncoming(stored)
	}
	return ackErr
}

// Deadlines measure inactivity rather than the size-dependent whole transfer.
type fileActivityWriter struct{ net.Conn }

func (w fileActivityWriter) Write(data []byte) (int, error) {
	_ = w.SetWriteDeadline(time.Now().Add(fileDeadline))
	return w.Conn.Write(data)
}

type fileActivityReader struct {
	conn   net.Conn
	reader io.Reader
}

func (r fileActivityReader) Read(data []byte) (int, error) {
	_ = r.conn.SetReadDeadline(time.Now().Add(fileDeadline))
	return r.reader.Read(data)
}
