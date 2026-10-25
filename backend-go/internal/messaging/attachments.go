package messaging

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (t *Service) SendAttachment(id, target string, meta domain.FileAttachment) (*domain.MessagePayload, error) {
	if err := meta.Validate(); err != nil {
		return nil, err
	}
	trace := t.Diagnostics.Begin(id, "file", "sender", "TCP", target)
	return t.AcceptMessage(id, target, meta.Name, "FILE", time.Now(), trace, &meta)
}
