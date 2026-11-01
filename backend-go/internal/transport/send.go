package transport

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"strings"
	"time"
)

// KNOWN-DEFECT: network I/O and an unbounded mutex wait share the connection lock (fix in Step 3).
func (t *Service) SendOnPooledConn(pc *PooledConn, payloadBytes []byte, trace *diagnostics.Trace) (bool, error) {
	trace.Mark("connection_lock_wait", "shared with heartbeat and typing")
	pc.Mu.Lock()
	trace.Mark("connection_lock_acquired", "write + ACK use one 2500ms deadline")
	defer pc.Mu.Unlock()

	if !pc.IsAlive || pc.Conn == nil {
		return false, fmt.Errorf("connection is closed")
	}

	// Requirement 2a: 2-3 second write+ACK deadline
	deadline := time.Now().Add(config.MessageDeadline)
	_ = pc.Conn.SetWriteDeadline(deadline)
	_ = pc.Conn.SetReadDeadline(deadline)

	if _, err := pc.Conn.Write(payloadBytes); err != nil {
		pc.IsAlive = false
		_ = pc.Conn.Close()
		return false, err
	}

	trace.Mark("written", "pooled connection")
	ackBytes, err := protocol.ReadFrame(pc.Reader)
	trace.Failure(err)
	trace.Mark("ack_wait_completed", "pooled ACK read returned")
	if err != nil || len(ackBytes) == 0 {
		pc.IsAlive = false
		_ = pc.Conn.Close()
		return false, fmt.Errorf("read ACK failed: %w", err)
	}

	var sent domain.MessagePayload
	if err := json.Unmarshal(payloadBytes, &sent); err != nil {
		return false, err
	}
	if err := protocol.ValidateACK(ackBytes, sent.ID, expectedACKStatus(&sent)); err != nil {
		pc.IsAlive = false
		_ = pc.Conn.Close()
		return false, err
	}
	trace.Mark("ack_received", "validated protocol version, ACK type, message ID and memory-delivery status")
	pc.LastUsedAt = time.Now()
	return true, nil
}

func (t *Service) AttemptDirectSend(msg *domain.MessagePayload) error {
	id := msg.DiagnosticID
	if id == "" {
		id = msg.ID
	}
	trace := t.Diagnostics.Begin(id, "message", "sender", "TCP", msg.TargetPeerID)
	trace.Mark("outbox_attempt", "background retry")
	return t.AttemptDirectSendObserved(msg, trace)
}

func (t *Service) AttemptDirectSendObserved(msg *domain.MessagePayload, trace *diagnostics.Trace) (resultErr error) {
	defer func() { trace.Failure(resultErr) }()
	targetPeerID := msg.TargetPeerID
	if targetPeerID == "" {
		targetPeerID = msg.To
	}
	if t.Security != nil {
		if err := t.Security.CheckBound(msg, targetPeerID); err != nil {
			return domain.SecurityError{Reason: err.Error(), Code: domain.SecurityErrorCode(err)}
		}
	}
	_, targetAddr, err := t.ResolveTargetPeer(targetPeerID)
	if err != nil {
		return err
	}

	wire := *msg
	self := t.Store.GetSelfPeer()
	wire.TCPPort = self.TCPPort
	wire.AdvertisedIP = self.IPAddress
	payloadBytes, err := protocol.EncodeFrame(wire)
	if err != nil {
		return err
	}

	if msg.FileAttachment != nil {
		return t.sendAttachment(targetAddr, wire, trace)
	}
	trace.Attempt(targetAddr, false)
	trace.Mark("dial_or_reuse_started", "pool dial timeout 2000ms")
	dialStarted := time.Now()
	// 1. Attempt send over pooled persistent connection
	pooledConn, poolErr := t.Pool.GetOrCreate(targetPeerID, targetAddr)
	trace.Failure(poolErr)
	trace.Mark("dial_or_reuse_completed", "")
	if poolErr == nil && pooledConn != nil {
		trace.Connection(pooledConn.Conn, pooledConn.CreatedAt, pooledConn.CreatedAt.Before(dialStarted))
		ackReceived, sendErr := t.SendOnPooledConn(pooledConn, payloadBytes, trace)
		trace.Failure(sendErr)
		if ackReceived && sendErr == nil {
			return nil
		}
	}

	trace.Attempt(targetAddr, true)
	trace.Mark("fresh_retry_started", "remove stale connection then dial with 1500ms timeout")
	// 2. Retry on fresh connection
	t.Pool.Remove(targetAddr)
	t.Pool.RetriesPerformed.Add(1)

	freshConn, freshReader, dialErr := t.Pool.DialTCP(targetAddr, config.FreshDialTimeout, targetPeerID)
	if dialErr != nil {
		return dialErr
	}
	trace.Mark("fresh_dial_completed", "")
	adopted := false
	defer func() {
		if !adopted {
			_ = freshConn.Close()
		}
	}()

	_ = freshConn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
	_ = freshConn.SetReadDeadline(time.Now().Add(config.MessageDeadline))

	if _, wErr := freshConn.Write(payloadBytes); wErr != nil {
		return wErr
	}

	trace.Mark("written", "fresh retry connection")
	ackBytes, rErr := protocol.ReadFrame(freshReader)
	trace.Failure(rErr)
	trace.Mark("ack_wait_completed", "fresh retry ACK read returned")
	if rErr != nil || len(ackBytes) == 0 {
		return fmt.Errorf("peer at %s did not ACK", targetAddr)
	}

	if err := protocol.ValidateACK(ackBytes, msg.ID, expectedACKStatus(msg)); err != nil {
		return err
	}
	trace.Mark("ack_received", "validated fresh retry ACK")
	// Fresh retry succeeded! Adopt connection into pool
	NewPeerConnectionPooled := &PooledConn{
		PeerID:          targetPeerID,
		TargetAddr:      targetAddr,
		Conn:            freshConn,
		Reader:          freshReader,
		CreatedAt:       time.Now(),
		LastUsedAt:      time.Now(),
		LastHeartbeatAt: time.Now(),
		IsAlive:         true,
	}
	trace.Connection(NewPeerConnectionPooled.Conn, NewPeerConnectionPooled.CreatedAt, false)
	trace.Mark("fresh_connection_metadata", "local and remote socket addresses recorded")
	t.Pool.Mu.Lock()
	t.Pool.Conns[targetAddr] = NewPeerConnectionPooled
	t.Pool.Conns[targetPeerID] = NewPeerConnectionPooled
	t.Pool.Mu.Unlock()
	adopted = true

	return nil
}

func expectedACKStatus(m *domain.MessagePayload) string {
	if strings.EqualFold(m.Type, "CLEAR_CHAT") || strings.EqualFold(m.Type, "READ_RECEIPT") {
		return "OK"
	}
	return "DELIVERED"
}
