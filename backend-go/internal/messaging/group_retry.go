package messaging

import (
	"fmt"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

// Called only by an explicit local Retry. Background work keeps CheckBound's
// original generation; unlike direct reset/retry, groups cannot retarget a
// signed member to a replacement key without an owner membership revision.
func (t *Service) reviewGroupRetry(wire *domain.MessagePayload) error {
	if t.Security != nil {
		if wire.TargetDeviceID == "" || wire.DeviceID != t.Security.Identity.ID {
			return fmt.Errorf("older group delivery has no verified member binding; review the group invitation")
		}
		if err := t.Security.Bind(wire, wire.TargetDeviceID); err != nil {
			return err
		}
		conversation, ok := t.Security.Conversation(wire.TargetDeviceID)
		if !ok {
			return fmt.Errorf("the original group member is not paired")
		}
		wire.TargetPeerID = conversation
	}
	wire.Status, wire.ErrorMessage, wire.ErrorCode = "SENDING", "", ""
	wire.AttemptCount = 0
	wire.CreatedAt = time.Now().UnixMilli()
	wire.NextRetryTime = wire.CreatedAt
	return nil
}

func (t *Service) retryGroupMessage(g domain.GroupRecord, old domain.GroupMessage) (domain.GroupMessage, error) {
	var retry []*domain.MessagePayload
	for _, envelope := range g.Outbox {
		e := envelope.GroupEnvelope
		if e == nil || e.Kind != "message" || e.Message == nil || e.Message.ID != old.ID || envelope.Status != "FAILED" {
			continue
		}
		var member *domain.GroupMember
		for i := range g.Group.Members {
			if g.Group.Members[i].ID == e.RecipientID {
				member = &g.Group.Members[i]
				break
			}
		}
		if member == nil {
			continue
		} // Never re-enqueue a removed recipient.
		if t.Security != nil && (member.DeviceID != envelope.TargetDeviceID || e.ActorID != g.SelfID) {
			return domain.GroupMessage{}, fmt.Errorf("the signed group member changed; old delivery cannot target a replacement key")
		}
		e.Revision = g.Group.Revision
		if err := t.reviewGroupRetry(envelope); err != nil {
			return domain.GroupMessage{}, err
		}
		retry = append(retry, envelope)
	}
	if len(retry) == 0 {
		return old, nil
	}
	if err := t.commitGroupState(g, retry); err != nil {
		return domain.GroupMessage{}, err
	}
	updated, _ := t.Groups.GetGroupRecord(g.Group.ID)
	for _, message := range updated.Messages {
		if message.ID == old.ID {
			return message, nil
		}
	}
	return old, nil
}
