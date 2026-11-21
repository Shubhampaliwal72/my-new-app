package messaging

import (
	"errors"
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
	if envelope.TransferID == "" && !domain.DurableGroupControl(envelope) && time.Now().UnixMilli()-envelope.CreatedAt >= retryWindowMS(envelope) {
		envelope.Status = "FAILED"
		envelope.ErrorMessage = retryFailure(envelope)
		t.Groups.UpdateGroupDelivery(envelope)
		t.groupChanged(envelope.GroupEnvelope.GroupID)
		return true, 0
	}
	err := t.Network.AttemptDirectSendObserved(envelope, trace)
	if err == nil {
		envelope.Status = "DELIVERED"
		envelope.ErrorMessage = ""
		envelope.ErrorCode = ""
		t.Groups.UpdateGroupDelivery(envelope)
		t.groupChanged(envelope.GroupEnvelope.GroupID)
		return true, 0
	}
	trace.Failure(err)
	var denied domain.SecurityError
	if errors.As(err, &denied) {
		envelope.Status = "FAILED"
		envelope.ErrorMessage = err.Error()
		envelope.ErrorCode = domain.DeliveryErrorCode(err)
		t.Groups.UpdateGroupDelivery(envelope)
		t.groupChanged(envelope.GroupEnvelope.GroupID)
		return true, 0
	}
	envelope.AttemptCount++
	delay := t.Policy.Delay(envelope.AttemptCount)
	envelope.NextRetryTime = time.Now().Add(delay).UnixMilli()
	envelope.ErrorCode = domain.DeliveryErrorCode(err)
	t.Groups.UpdateGroupDelivery(envelope)
	return false, delay
}
