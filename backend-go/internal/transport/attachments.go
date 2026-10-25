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
	conn, err := net.DialTimeout("tcp", address, config.PoolDialTimeout)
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
	frame, err := protocol.EncodeFrame(wire)
	if err != nil {
		return err
	}
	if _, err = conn.Write(frame); err != nil {
		return err
	}
	reader := bufio.NewReader(conn)
	line, err := reader.ReadBytes('\n')
	if err != nil {
		return err
	}
	if err = protocol.ValidateACK(line, wire.ID, "READY"); err != nil {
		return domain.FileUnsupportedError{}
	}
	if _, err = io.CopyN(conn, file, meta.Size); err != nil {
		return err
	}
	trace.Mark("file_written", "streamed file bytes; awaiting receiver checksum/storage ACK")
	line, err = reader.ReadBytes('\n')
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
	meta := *msg.FileAttachment
	if err := meta.Validate(); err != nil {
		return err
	}
	if meta.SHA256 == "" {
		return fmt.Errorf("file checksum required")
	}
	_ = conn.SetDeadline(time.Now().Add(fileDeadline))
	if _, err := conn.Write(protocol.ACK(msg.ID, "READY")); err != nil {
		return err
	}
	saved, err := t.Files.SaveAttachment(meta, io.LimitReader(reader, meta.Size))
	if err != nil {
		return err
	}
	msg.Type = "FILE"
	msg.Body = saved.Name
	msg.FileAttachment = &saved
	stored, inserted := t.Receiver.StoreIncoming(msg, remoteIP, self, trace)
	_, ackErr := conn.Write(protocol.ACK(msg.ID, "DELIVERED"))
	trace.Mark("file_stored", "checksum validated and file stored before delivery ACK")
	if inserted {
		t.Receiver.PublishIncoming(stored)
	}
	return ackErr
}
