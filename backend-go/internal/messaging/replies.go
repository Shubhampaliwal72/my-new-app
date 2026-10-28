package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (t *Service) SendReply(req domain.SendMessageRequest, accepted time.Time) (*domain.MessagePayload, error) {
	if !validGroupText(req.Body, 20000) || req.ID == req.ReplyToMessageID {
		return nil, fmt.Errorf("invalid reply message")
	}
	trace := t.Diagnostics.Begin(req.ID, "message", "sender", "TCP", req.TargetPeerID)
	return t.acceptMessage(req.ID, req.TargetPeerID, req.Body, "text", accepted, trace, req.ReplyToMessageID)
}
