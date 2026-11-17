package storage

import "github.com/yourname/messenger-backend/internal/domain"

func applyGroupDelivery(record *domain.GroupRecord, wire *domain.MessagePayload) {
	e := wire.GroupEnvelope
	if e == nil || e.Kind != "message" || e.Message == nil {
		return
	}
	for i := range record.Messages {
		message := &record.Messages[i]
		if message.ID != e.Message.ID {
			continue
		}
		if message.Deliveries == nil {
			message.Deliveries = map[string]string{}
		}
		message.Deliveries[e.RecipientID] = wire.Status
		all, pending := true, false
		for _, status := range message.Deliveries {
			all = all && status == "DELIVERED"
			pending = pending || domain.IsPending(status)
		}
		if all {
			message.Status = "DELIVERED"
		} else if pending {
			message.Status = "SENDING"
		} else {
			message.Status = "FAILED"
		}
	}
}
