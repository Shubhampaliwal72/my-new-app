package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (t *Service) deliverGroup(envelope *domain.MessagePayload, trace *diagnostics.Trace) (bool, time.Duration) {
	if t.Groups == nil {
		return true, 0
	}
	stored, ok := t.Groups.GroupDelivery(envelope.GroupEnvelope.GroupID, envelope.ID)
	if !ok || !domain.IsPending(stored.Status) {
		return true, 0
	}
	*envelope = *stored
	if time.Now().UnixMilli()-envelope.CreatedAt >= config.OutboxExpiryMS {
		envelope.Status = "FAILED"
		envelope.ErrorMessage = "Device did not receive this group event within 30 seconds. Retry when it is online."
		t.Groups.UpdateGroupDelivery(envelope)
		t.groupChanged(envelope.GroupEnvelope.GroupID)
		return true, 0
	}
	err := t.Network.AttemptDirectSendObserved(envelope, trace)
	if err == nil {
		envelope.Status = "DELIVERED"
		envelope.ErrorMessage = ""
		t.Groups.UpdateGroupDelivery(envelope)
		t.groupChanged(envelope.GroupEnvelope.GroupID)
		return true, 0
	}
	trace.Failure(err)
	envelope.AttemptCount++
	delay := t.Policy.Delay(envelope.AttemptCount)
	envelope.NextRetryTime = time.Now().Add(delay).UnixMilli()
	t.Groups.UpdateGroupDelivery(envelope)
	return false, delay
}
