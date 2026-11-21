package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strconv"
	"time"
)

func (t *Service) RegisterTCPPeer(ip, name string) string {
	return t.Learning.RegisterTCPPeer(ip, name)
}
func (t *Service) MarkSeen(id string) bool   { return t.Dedup.MarkSeen(id) }
func (t *Service) MarkRead(peer string)      { t.Store.MarkRead(peer) }
func (t *Service) ClearMessages(peer string) { t.Store.ClearMessages(peer) }

// StoreIncoming finishes normalization and memory insertion on the socket reader.
func (t *Service) StoreIncoming(m domain.MessagePayload, remoteIP string, self *domain.Peer, trace *diagnostics.Trace) (domain.MessagePayload, bool) {
	m = t.prepareIncoming(m, remoteIP, self, trace)
	inserted := t.Store.InsertMemory(m.SenderPeerID, &m)
	trace.Mark("memory_insert_completed", "ID-only dedup and owned memory insertion completed before ACK")
	return m, inserted
}

func (t *Service) prepareIncoming(m domain.MessagePayload, remoteIP string, self *domain.Peer, trace *diagnostics.Trace) domain.MessagePayload {
	port := m.TCPPort
	if port <= 0 {
		_, value, _ := net.SplitHostPort(m.SenderPeerID)
		port, _ = strconv.Atoi(value)
	}
	canonical := remoteIP
	if port > 0 {
		canonical = net.JoinHostPort(remoteIP, strconv.Itoa(port))
	}
	if m.AuthenticatedConversation != "" {
		canonical = m.AuthenticatedConversation
	}
	m.HistoryInstance = ""
	m.DeletedAt = 0
	m.EditedAt = 0
	if len(m.ReplyToMessageID) > 200 {
		m.ReplyToMessageID = ""
	}
	m.ProtocolVersion = 0
	m.Outgoing = false
	m.Status = "DELIVERED"
	m.LocalReceiveTimestamp = time.Now().UnixMilli()
	if m.Timestamp == 0 {
		m.Timestamp = m.LocalReceiveTimestamp
	}
	m.SenderPeerID = canonical
	m.TargetPeerID = ""
	m.To = fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	m.EditProvenance = nil
	m.DeleteProvenance = nil
	m.WithdrawalKey = ""
	if t.Security != nil {
		directEditProvenance(&m, m.AuthenticatedDeviceID, t.Security.Identity.ID)
		directDeleteProvenance(&m, m.AuthenticatedDeviceID, t.Security.Identity.ID)
	}
	return m
}

// CommitTransferMessage publishes a completed resumable file only after the
// storage transaction commits both attachment reference and transfer outcome.
func (t *Service) CommitTransferMessage(m domain.MessagePayload, remoteIP string, self *domain.Peer, trace *diagnostics.Trace, transferID string) (domain.MessagePayload, bool, error) {
	m = t.prepareIncoming(m, remoteIP, self, trace)
	repository, ok := t.Store.(interface {
		CommitIncomingTransfer(string, *domain.MessagePayload, string) error
	})
	if !ok {
		return m, false, fmt.Errorf("durable transfer history unavailable")
	}
	if err := repository.CommitIncomingTransfer(m.SenderPeerID, &m, transferID); err != nil {
		return m, false, err
	}
	trace.Mark("transfer_history_committed", "verified attachment and message occurrence committed")
	t.PublishIncoming(m)
	return m, true, nil
}
func (t *Service) PublishIncoming(m domain.MessagePayload) {
	ip, _, err := net.SplitHostPort(m.SenderPeerID)
	if err != nil {
		ip = m.SenderPeerID
	}
	t.Learning.LearnTCP(ip, m)
	t.Store.PublishStored(&m)
}
func (t *Service) ReceiveMessage(m domain.MessagePayload, ip string, self *domain.Peer, trace *diagnostics.Trace) {
	m, inserted := t.StoreIncoming(m, ip, self, trace)
	if inserted {
		t.PublishIncoming(m)
	}
}
func (t *Service) PublishTyping(peer string, msg domain.MessagePayload, ip, traceID string) {
	payload := domain.TypingEvent(peer, msg.From, ip, msg.To, msg.Body == "true" || msg.Body == "1", time.Now().UnixMilli())
	payload["diagnosticId"] = traceID
	payload["diagnosticTransport"] = "TCP"
	if msg.TypingCounter > 0 {
		payload["counter"] = msg.TypingCounter
	}
	t.Publisher.BroadcastTopic("/topic/typing", payload)
}
