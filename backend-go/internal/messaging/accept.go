package messaging

import (
	"errors"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

// AcceptMessage performs only validation and memory work before nonblocking enqueue.
func (t *Service) AcceptMessage(id, target, body, kind string, accepted time.Time, trace *diagnostics.Trace, attachments ...*domain.FileAttachment) (*domain.MessagePayload, error) {
	return t.acceptMessage(id, target, body, kind, accepted, trace, "", attachments...)
}
func (t *Service) acceptMessage(id, target, body, kind string, accepted time.Time, trace *diagnostics.Trace, reply string, attachments ...*domain.FileAttachment) (*domain.MessagePayload, error) {
	if strings.TrimSpace(body) == "" || strings.TrimSpace(target) == "" {
		return nil, fmt.Errorf("target and body are required")
	}
	if t.Security != nil && strings.EqualFold(kind, "CLEAR_CHAT") {
		return nil, fmt.Errorf("review and confirm a fixed clear scope using the updated app")
	}
	if kind == "" {
		kind = "text"
	}
	peer, _, err := t.Network.ResolveTargetPeer(target)
	if err != nil {
		return nil, err
	}
	if peer.TCPPort < 1 || peer.TCPPort > 65535 {
		return nil, fmt.Errorf("invalid target TCP port")
	}
	// Canonicalize aliases so initial sends and recovered outbox entries share one lane.
	target = peer.ID
	if target == "" {
		return nil, fmt.Errorf("invalid target")
	}
	if reply != "" {
		if len(reply) > 200 {
			return nil, fmt.Errorf("invalid reply reference")
		}
		found := false
		if scoped, ok := t.Store.(interface{ HasMessageInConversation(string, string) bool }); ok {
			found = scoped.HasMessageInConversation(target, reply)
		} else {
			for _, old := range t.Store.GetMessages(target) {
				found = found || old.ID == reply
			}
		}
		if !found {
			return nil, fmt.Errorf("original message is not in this conversation")
		}
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	for _, old := range t.Store.GetMessages(target) {
		if id != "" && old.ID == id {
			copy := *old
			if copy.Status == domain.Failed && domain.CanTransition(copy.Status, domain.Sending) {
				if t.Security != nil {
					if err := t.Security.BindRetry(&copy, target); err != nil {
						return nil, err
					}
				}
				copy.Status = domain.Sending
				copy.ErrorMessage = ""
				copy.ErrorCode = ""
				copy.CreatedAt = time.Now().UnixMilli()
				copy.AttemptCount = 1
				copy.NextRetryTime = time.Now().UnixMilli()
				t.Store.UpdateMessage(&copy)
				t.Network.EnqueueMessage(&copy, trace)
			}
			return &copy, nil
		}
	}
	if strings.TrimSpace(id) == "" {
		id = fmt.Sprintf("msg-%d-%s", time.Now().UnixNano(), t.Store.View().InstanceID)
	}
	sequence := uint64(0)
	if !strings.EqualFold(kind, "CLEAR_CHAT") {
		sequence = t.NextSequence(target)
	}
	self := t.Store.GetSelfPeer()
	now := time.Now().UnixMilli()
	m := &domain.MessagePayload{ReplyToMessageID: reply, DiagnosticID: trace.EventID, ID: id, Seq: sequence, Type: kind, From: self.DisplayName, DisplayName: self.DisplayName, SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort), To: target, TargetPeerID: target, Body: body, Timestamp: now, CreatedAt: now, NextRetryTime: now + config.BackoffFirst.Milliseconds(), AttemptCount: 1, Outgoing: true, Status: "SENDING"}
	if t.Security != nil {
		if err := t.Security.Bind(m, target); err != nil {
			return nil, err
		}
	}
	if len(attachments) > 0 && attachments[0] != nil {
		copy := *attachments[0]
		m.FileAttachment = &copy
	}
	if t.Security != nil && m.Type == "text" && m.FileAttachment == nil {
		m.EditOrigin, err = domain.NewEditOrigin()
		if err != nil {
			return nil, err
		}
		directEditProvenance(m, m.DeviceID, m.TargetDeviceID)
	}
	if t.Security != nil && m.FileAttachment != nil {
		m.DeleteOrigin, err = domain.NewEditOrigin()
		if err != nil {
			return nil, err
		}
		directDeleteProvenance(m, m.DeviceID, m.TargetDeviceID)
		m.TransferID, err = domain.ClearID()
		if err != nil {
			return nil, err
		}
		m.TransferOccurrence, err = domain.ClearID()
		if err != nil {
			return nil, err
		}
	}
	if strings.EqualFold(kind, "CLEAR_CHAT") {
		if !t.Network.EnqueueMessage(m, trace) {
			return nil, fmt.Errorf("conversation command queue is busy")
		}
		trace.Mark("control_queued", "clear command is transient and never stored as a chat message")
		return m, nil
	}
	preparedTransfer := false
	if t.Security != nil && m.FileAttachment != nil {
		preparer, ok := t.Store.(interface {
			PrepareOutgoingFile(string, *domain.MessagePayload) error
		})
		if !ok {
			return nil, fmt.Errorf("resumable file storage is unavailable")
		}
		if err := preparer.PrepareOutgoingFile(target, m); err != nil {
			return nil, err
		}
		preparedTransfer = true
	}
	if preparedTransfer {
		t.Store.PublishStored(m)
	} else {
		t.Store.AddMessage(target, m)
	}
	response := *m // The accepted response cannot race the worker's status updates.
	t.Network.EnqueueMessage(m, trace)
	trace.Mark("accepted_and_queued", "SENDING stored; saturated lanes are recovered by the outbox scanner")
	return &response, nil
}

// DeliverMessage is invoked only by the single sender for this peer. Retries
// remain at the head of that lane; another peer has a different worker.
func (t *Service) DeliverMessage(m *domain.MessagePayload, trace *diagnostics.Trace) (bool, time.Duration) {
	if m.GroupEnvelope != nil {
		return t.deliverGroup(m, trace)
	}
	if strings.EqualFold(m.Type, "CLEAR_CHAT") {
		return t.deliverClear(m, trace)
	}
	found := false
	for _, current := range t.Store.GetMessages(m.TargetPeerID) {
		if current.ID == m.ID {
			found = true
			*m = *current
			break
		}
	}
	if !found {
		return true, 0
	} // A cleared/deleted pending message must not reappear.
	if !domain.IsPending(m.Status) {
		return true, 0
	}
	now := time.Now().UnixMilli()
	if m.TransferID == "" && m.CreatedAt > 0 && now-m.CreatedAt >= retryWindowMS(m) {
		m.Status = "FAILED"
		m.ErrorMessage = retryFailure(m)
		t.Store.UpdateMessage(m)
		t.Publisher.BroadcastTopic("/topic/messages", m)
		return true, 0
	}
	if peer, ok := t.Store.View().PeerRegistry.Lookup(m.TargetPeerID); t.Security == nil && ok && !domain.IsOnline(peer.Status) {
		return false, time.Duration(config.OfflineRetryMS) * time.Millisecond
	}
	trace.Mark("dequeued", "single per-peer sender attempt")
	start := time.Now()
	err := t.Network.AttemptDirectSendObserved(m, trace)
	if err == nil {
		stillStored := false
		for _, current := range t.Store.GetMessages(m.TargetPeerID) {
			if current.ID == m.ID {
				stillStored = true
				break
			}
		}
		if !stillStored {
			return true, 0
		}
		m.Status = "DELIVERED"
		m.ErrorMessage = ""
		m.ErrorCode = ""
		t.Store.UpdateMessage(m)
		t.Publisher.BroadcastTopic("/topic/messages", m)
		t.Store.RecordHopTiming(domain.HopTimings{MessageID: m.ID, SenderTotalMs: time.Since(start).Milliseconds(), RoundTripMs: time.Since(start).Milliseconds(), Timestamp: now})
		return true, 0
	}
	var unsupported domain.FileUnsupportedError
	var denied domain.SecurityError
	if errors.As(err, &unsupported) || errors.As(err, &denied) {
		m.Status = "FAILED"
		m.ErrorMessage = err.Error()
		m.ErrorCode = domain.DeliveryErrorCode(err)
		t.Store.UpdateMessage(m)
		t.Publisher.BroadcastTopic("/topic/messages", m)
		return true, 0
	}
	m.AttemptCount++
	delay := t.Policy.Delay(m.AttemptCount)
	m.NextRetryTime = time.Now().Add(delay).UnixMilli()
	// A temporary network failure stays SENDING; only expiry presents a failure.
	m.ErrorMessage = ""
	m.ErrorCode = domain.DeliveryErrorCode(err)
	t.Store.UpdateMessage(m)
	trace.Failure(err)
	return false, delay
}

func (t *Service) deliverClear(m *domain.MessagePayload, trace *diagnostics.Trace) (bool, time.Duration) {
	if time.Now().UnixMilli()-m.CreatedAt > config.OutboxExpiryMS {
		trace.Mark("control_expired", "clear command delivery window ended")
		return true, 0
	}
	err := t.Network.AttemptDirectSendObserved(m, trace)
	if err == nil {
		trace.Mark("control_completed", "peer acknowledged clear; no chat/status event published")
		return true, 0
	}
	trace.Failure(err)
	m.AttemptCount++
	return false, t.Policy.Delay(m.AttemptCount)
}
