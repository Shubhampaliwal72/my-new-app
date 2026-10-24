package transport

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"time"
)

func (t *Service) HandleIncomingConnection(conn net.Conn) {
	defer conn.Close()
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
		_ = tcpConn.SetKeepAlive(true)
		_ = tcpConn.SetKeepAlivePeriod(config.KeepAlivePeriod)
	}

	// 256 KB buffer for high-throughput single-read line framing (Requirement 7b)
	reader := bufio.NewReaderSize(conn, config.TCPBuffer)

	for {
		_ = conn.SetReadDeadline(time.Now().Add(config.InboundIdle))
		readStarted := time.Now()
		line, err := reader.ReadBytes('\n')
		readDone := time.Now()
		if err != nil {
			return
		}
		if len(line) == 0 {
			continue
		}

		var msg domain.MessagePayload
		if err := json.Unmarshal(line, &msg); err != nil {
			continue
		}

		var trace *diagnostics.Trace
		kind := "message"
		if strings.EqualFold(msg.Type, "TYPING") {
			kind = "typing"
		}
		if kind == "typing" || (msg.Type != "PING" && msg.Type != "PROBE" && msg.Type != "READ_RECEIPT" && msg.Type != "CLEAR_CHAT") {
			id := msg.DiagnosticID
			if id == "" {
				id = msg.ID
			}
			trace = t.Diagnostics.Begin(id, kind, "receiver", "TCP", netinfo.RemoteIPv4(conn))
			trace.Mark("read", fmt.Sprintf("blocking read wait %.3fms includes idle time; NOT wire latency", float64(readDone.Sub(readStarted).Microseconds())/1000))
			trace.SocketAddresses(conn)
			trace.Mark("parsed", fmt.Sprintf("JSON parse %.3fms", float64(time.Since(readDone).Microseconds())/1000))
		}
		remoteIP := netinfo.RemoteIPv4(conn)
		self := t.Store.GetSelfPeer()
		msgType := strings.ToUpper(strings.TrimSpace(msg.Type))

		if msgType == "PING" || msgType == "PROBE" {
			pong, _ := json.Marshal(domain.MessagePayload{
				Type:         "PONG",
				Status:       "OK",
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
				AdvertisedIP: self.IPAddress,
				TCPPort:      self.TCPPort,
			})
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write(append(pong, '\n'))
			go func() {
				t.Learner.RegisterTCPPeer(remoteIP, msg.DisplayName)
			}()
			continue
		}

		if msgType == "READ_RECEIPT" {
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write([]byte(protocol.ACKOK))
			go func() {
				t.Learner.RegisterTCPPeer(remoteIP, msg.From)
				t.Controls.MarkRead(msg.From)
			}()
			continue
		}

		if msgType == "TYPING" {
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, ackErr := conn.Write([]byte(protocol.ACKOK))
			trace.Failure(ackErr)
			trace.Mark("ack_write_completed", "typing ACK preserves current behavior")
			if ackErr == nil {
				trace.Mark("ack_sent", "typing ACK")
			}
			trace.Mark("storage_not_applicable", "typing is never persisted")
			go func() {
				canonicalPeerID := t.Learner.RegisterTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
				}
				t.Controls.PublishTyping(canonicalPeerID, msg, remoteIP, trace.EventID)
			}()
			continue
		}

		if msgType == "CLEAR_CHAT" {
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write([]byte(protocol.ACKOK))
			go func() {
				canonicalPeerID := t.Learner.RegisterTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = remoteIP
				}
				t.Controls.ClearMessages(canonicalPeerID)
			}()
			continue
		}

		// KNOWN-DEFECT: ACK precedes dedup, memory storage and persistence (fix in Step 3).
		_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
		_, ackErr := conn.Write([]byte(protocol.ACKDelivered))
		trace.Failure(ackErr)
		trace.Mark("ack_write_completed", "before dedup, memory storage, disk and WebSocket")
		if ackErr == nil {
			trace.Mark("ack_sent", "before dedup, memory storage, disk and WebSocket")
		}

		// Requirement 2c: Deduplication check: ignore duplicates (keep last N IDs per peer)
		if t.Receiver.MarkSeen(msg.ID) {
			trace.Mark("duplicate_dropped", "ACK was still sent")
			log.Printf("[DEDUP] Duplicate message ignored: id=%s from=%s seq=%d", msg.ID, msg.From, msg.Seq)
			continue
		}

		// Process message asynchronously
		go t.Receiver.ReceiveMessage(msg, remoteIP, self, trace)
	}
}
