package transport

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"time"
)

func (t *Service) HandleIncomingConnection(conn net.Conn) {
	defer conn.Close()
	if t.Security != nil {
		secured, err := t.Security.Accept(conn)
		if err != nil {
			return
		}
		conn = secured
		defer conn.Close()
	}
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
		line, err := protocol.ReadFrame(reader)
		readDone := time.Now()
		if err != nil {
			return
		}
		if len(line) == 0 {
			continue
		}

		var msg domain.MessagePayload
		if err := json.Unmarshal(line, &msg); err != nil {
			return
		}
		if t.Security != nil {
			if err := t.Security.CheckIncoming(conn, &msg); err != nil {
				return
			}
		}
		if len(msg.ID) > 512 || len(msg.DisplayName) > 256 || len(msg.From) > 256 || len(msg.ReplyToMessageID) > 200 {
			return
		}

		var trace *diagnostics.Trace
		kind := "message"
		if strings.EqualFold(msg.Type, "TYPING") {
			kind = "typing"
		}
		if kind == "typing" || msg.FileAttachment != nil || (msg.Type != "PING" && msg.Type != "PROBE" && msg.Type != "READ_RECEIPT" && msg.Type != "CLEAR_CHAT") {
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
		if msgType == "PROBE" && msg.Body == domain.GroupOffer && msg.GroupEnvelope != nil {
			status := "DELIVERED"
			localIP, _, _ := net.SplitHostPort(conn.LocalAddr().String())
			handler, ok := t.Controls.(domain.GroupReceiver)
			if !ok {
				status = "REJECTED"
			} else if err := handler.ReceiveGroupEnvelope(msg, remoteIP, localIP); err != nil {
				status = "REJECTED"
			}
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write(protocol.ACK(msg.ID, status))
			continue
		}

		if msgType == "PROBE" && (msg.Body == domain.FileOffer || msg.Body == domain.GroupFileOffer) && msg.FileAttachment != nil {
			if err := t.receiveAttachment(conn, reader, msg, remoteIP, self, trace); err != nil {
				trace.Failure(err)
				return
			}
			continue
		}
		if msgType == "PING" || msgType == "PROBE" {
			pong, _ := protocol.EncodeFrame(domain.MessagePayload{
				TargetDeviceID: msg.DeviceID,
				DeviceID:       self.DeviceID,
				Type:           "PONG",
				Status:         "OK",
				From:           self.DisplayName,
				DisplayName:    self.DisplayName,
				SenderPeerID:   fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
				AdvertisedIP:   self.IPAddress,
				TCPPort:        self.TCPPort,
			})
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write(pong)
			go func() {
				t.Learner.LearnTCP(remoteIP, msg)
			}()
			continue
		}

		if msgType == "READ_RECEIPT" {
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write(protocol.ACK(msg.ID, "OK"))
			go func() {
				identity := msg
				if known, ok := t.Store.View().PeerRegistry.Lookup(fmt.Sprintf("%s:%d", remoteIP, msg.TCPPort)); ok && identity.DisplayName == "" {
					identity.DisplayName = known.DisplayName
				}
				peer := t.Learner.LearnTCP(remoteIP, identity)
				if msg.AuthenticatedConversation != "" {
					peer = msg.AuthenticatedConversation
				}
				if handler, ok := t.Controls.(interface{ ApplyReadReceipt(string, string) }); ok {
					handler.ApplyReadReceipt(peer, msg.ID)
				}
			}()
			continue
		}

		if msgType == "TYPING" {
			trace.Mark("storage_not_applicable", "typing is never persisted")
			go func() {
				canonicalPeerID := t.Learner.LearnTCP(remoteIP, msg)
				if msg.AuthenticatedConversation != "" {
					canonicalPeerID = msg.AuthenticatedConversation
				}
				if canonicalPeerID == "" {
					canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
				}
				t.Controls.PublishTyping(canonicalPeerID, msg, remoteIP, trace.EventID)
			}()
			continue
		}

		if msgType == "CLEAR_CHAT" {
			if t.Security != nil {
				return
			} // Dedicated paired control channel only; never fall back.
			canonicalPeerID := t.Learner.LearnTCP(remoteIP, msg)
			if msg.AuthenticatedConversation != "" {
				canonicalPeerID = msg.AuthenticatedConversation
			}
			if canonicalPeerID == "" {
				canonicalPeerID = remoteIP
			}
			if msg.ID != "" && !t.Receiver.MarkSeen("clear:"+msg.AuthenticatedDeviceID+":"+msg.ID) {
				t.Controls.ClearMessages(canonicalPeerID)
			}
			_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
			_, _ = conn.Write(protocol.ACK(msg.ID, "OK"))
			continue
		}

		if strings.TrimSpace(msg.ID) == "" {
			continue
		}
		stored, inserted := t.Receiver.StoreIncoming(msg, remoteIP, self, trace)
		_ = conn.SetWriteDeadline(time.Now().Add(config.MessageDeadline))
		_, ackErr := conn.Write(protocol.ACK(msg.ID, "DELIVERED"))
		trace.Failure(ackErr)
		trace.Mark("ack_write_completed", "after memory insertion; disk and UI not implied")
		if ackErr == nil {
			trace.Mark("ack_sent", "receiver memory contains this ID")
		}
		if inserted {
			t.Receiver.PublishIncoming(stored)
		} else {
			trace.Mark("duplicate_dropped", "ID already stored; re-ACK only")
		}
	}
}
