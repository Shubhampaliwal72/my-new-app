package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"github.com/yourname/messenger-backend/internal/protocol"
	"strings"
	"time"
)

func (t *Service) SendMessage(msgID, targetPeerID, body, msgType string) (*domain.MessagePayload, error) {
	return t.SendMessageObserved(msgID, targetPeerID, body, msgType, msgID)
}

func (t *Service) SendMessageObserved(msgID, targetPeerID, body, msgType, diagnosticID string, acceptedAt ...time.Time) (*domain.MessagePayload, error) {
	kind := "message"
	if msgType == "TYPING" {
		kind = "typing"
	}
	trace := t.Diagnostics.Begin(diagnosticID, kind, "sender", "TCP", targetPeerID)
	if len(acceptedAt) > 0 {
		trace.Mu.Lock()
		trace.Start = acceptedAt[0]
		trace.Last = acceptedAt[0]
		trace.Mu.Unlock()
	}
	trace.Mark("backend_accepted", "HTTP entry -> decoded request when invoked from HTTP; otherwise SendMessage entry")
	tRestRecv := time.Now()

	// Direct or typing: bypass queue if typing (Requirement 11)
	if msgType == "TYPING" {
		return t.SendDirect(msgID, targetPeerID, body, msgType, tRestRecv, trace)
	}

	return t.AcceptMessage(msgID, targetPeerID, body, msgType, tRestRecv, trace)
}

// Legacy synchronous adapter: storage owns values and enforces forward-only updates.
func (t *Service) SendDirect(msgID, targetPeerID, body, msgType string, tRestRecv time.Time, trace *diagnostics.Trace) (*domain.MessagePayload, error) {
	return t.sendDirect(msgID, targetPeerID, body, msgType, tRestRecv, trace, 0)
}
func (t *Service) sendDirect(msgID, targetPeerID, body, msgType string, tRestRecv time.Time, trace *diagnostics.Trace, counter uint64) (*domain.MessagePayload, error) {
	peer, targetAddr, err := t.Network.ResolveTargetPeer(targetPeerID)
	if err != nil {
		return nil, err
	}

	self := t.Store.GetSelfPeer()
	selfPeerID := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	canonicalID := strings.TrimSpace(msgID)
	if canonicalID == "" {
		canonicalID = fmt.Sprintf("msg-%d-%d", time.Now().UnixNano(), time.Now().UnixNano()%10000)
	}

	// Requirement 9: Sequence number allocated from Store
	var seq uint64
	if msgType != "TYPING" && msgType != "PING" {
		seq = t.NextSequence(targetPeerID)
	}

	now := time.Now().UnixMilli()
	trace.Mark("dequeued", "worker started, resolving target and constructing payload")
	msg := &domain.MessagePayload{
		DiagnosticID:  trace.EventID,
		TypingCounter: counter,
		ID:            canonicalID,
		Seq:           seq,
		Type:          msgType,
		From:          self.DisplayName,
		DisplayName:   self.DisplayName,
		SenderPeerID:  selfPeerID,
		To:            targetPeerID,
		TargetPeerID:  targetPeerID,
		Body:          body,
		Timestamp:     now,
		CreatedAt:     now,
		NextRetryTime: now + config.BackoffFirst.Milliseconds(),
		AttemptCount:  1,
		Outgoing:      true,
		Status:        "SENDING",
	}

	// Requirement 1a: Persist outgoing message immediately to disk
	if t.Security != nil {
		if err := t.Security.Bind(msg, targetPeerID); err != nil {
			return nil, err
		}
	}
	if msgType != "TYPING" && msgType != "PING" {
		t.Store.AddMessage(targetPeerID, msg)
	}

	if msgType == "TYPING" {
		wire := *msg
		wire.TCPPort = self.TCPPort
		wire.AdvertisedIP = self.IPAddress
		payloadBytes, _ := protocol.EncodeFrame(wire)
		return t.Network.SendTypingDirect(targetAddr, payloadBytes, msg)
	}

	// 1. Attempt immediate delivery
	tDialStart := time.Now()
	directErr := t.Network.AttemptDirectSendObserved(msg, trace)
	tAckDone := time.Now()

	if directErr == nil {
		msg.Status = "DELIVERED"
		msg.ErrorMessage = ""
		t.Store.UpdateMessage(msg)
		t.Publisher.BroadcastTopic("/topic/messages", msg)

		totalMs := tAckDone.Sub(tRestRecv).Milliseconds()
		log.Printf("[HOP-TIMING][SENDER] msg=%s seq=%d total=%dms status=%s", msg.ID, msg.Seq, totalMs, msg.Status)

		t.Store.RecordHopTiming(domain.HopTimings{
			MessageID:            msg.ID,
			SenderUIRecvToDialMs: tDialStart.Sub(tRestRecv).Milliseconds(),
			SenderTotalMs:        totalMs,
			RoundTripMs:          totalMs,
			Timestamp:            time.Now().UnixMilli(),
		})

		return msg, nil
	}

	// 2. Immediate delivery failed (peer offline / network blip): queued in persistent outbox!
	log.Printf("[Outbox] Direct send to %s failed (%v). Message %s queued for background retry.", targetPeerID, directErr, msg.ID)
	msg.Status = "SENDING"
	msg.ErrorMessage = fmt.Sprintf("Couldn't reach %s. Queued for automatic retry.", peer.DisplayName)
	t.Store.UpdateMessage(msg)
	t.Publisher.BroadcastTopic("/topic/messages", msg)
	if t.Outbox != nil {
		t.Outbox.Trigger()
	}

	return msg, nil
}
