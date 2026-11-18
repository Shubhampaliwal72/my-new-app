package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
)

// File transfers have a 60-second socket deadline, so retain their longer
// recovery window. Interactive text should expose manual Retry much sooner.
func retryWindowMS(m *domain.MessagePayload) int64 {
	if m.FileAttachment != nil {
		return config.FileOutboxExpiryMS
	}
	return config.OutboxExpiryMS
}

func retryFailure(m *domain.MessagePayload) string {
	if guidance := domain.ConnectionGuidance(m.ErrorCode); guidance != "" {
		return guidance
	}
	return fmt.Sprintf("Couldn't reach this device after %d seconds. Check that it is online, then choose Retry.", retryWindowMS(m)/1000)
}
