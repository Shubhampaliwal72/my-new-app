package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (t *Service) RegisterTCPPeer(ip, name string) string {
	return t.Learning.RegisterTCPPeer(ip, name)
}

func (t *Service) MarkSeen(id string) bool { return t.Dedup.MarkSeen(id) }

func (t *Service) MarkRead(peer string) { t.Store.MarkRead(peer) }

func (t *Service) ClearMessages(peer string) { t.Store.ClearMessages(peer) }

func (t *Service) ReceiveMessage(m domain.MessagePayload, remoteIP string, self *domain.Peer, trace *diagnostics.Trace) {
	trace.Mark("receiver_worker_started", "goroutine scheduled after ACK")
	canonicalPeerID := t.RegisterTCPPeer(remoteIP, m.From)
	trace.Mark("peer_registration_completed", "includes local interface/self checks and store lock")
	if canonicalPeerID == "" {
		canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
	}

	m.Outgoing = false
	m.Status = "DELIVERED"
	m.LocalReceiveTimestamp = time.Now().UnixMilli() // Requirement 10: Receiver's local receive time
	if m.ID == "" {
		m.ID = fmt.Sprintf("msg-%d", time.Now().UnixNano())
	}
	if m.Timestamp == 0 {
		m.Timestamp = m.LocalReceiveTimestamp
	}
	m.SenderPeerID = canonicalPeerID
	m.To = fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)

	t.Store.AddMessage(canonicalPeerID, &m)
	t.Publisher.BroadcastTopic("/topic/peers", t.Store.GetAllPeers())
}

func (t *Service) PublishTyping(canonicalPeerID string, msg domain.MessagePayload, remoteIP, traceID string) {
	t.Publisher.BroadcastTopic("/topic/typing", map[string]interface{}{
		"diagnosticId":        traceID,
		"diagnosticTransport": "TCP",
		"peerId":              canonicalPeerID,
		"from":                msg.From,
		"senderIp":            remoteIP,
		"targetPeerId":        msg.To,
		"isTyping":            msg.Body == "true" || msg.Body == "1",
		"event":               "typing",
		"timestamp":           time.Now().UnixMilli(),
	})
}
