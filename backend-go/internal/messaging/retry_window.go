package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
)

// Content retries are bounded independently from short-lived control frames.
// Resumable transfers have their own durable lifecycle and do not expire here.
func retryWindowMS(m *domain.MessagePayload) int64 {
	if isFileDelivery(m) {
		return config.FileOutboxExpiryMS
	}
	return config.MessageOutboxExpiryMS
}

func retryFailure(m *domain.MessagePayload) string {
	if guidance := domain.ConnectionGuidance(m.ErrorCode); guidance != "" {
		return guidance
	}
	return fmt.Sprintf("Couldn't reach this device within the %s delivery window. Check that it is online, then choose Retry.", retryWindowLabel(m))
}

func isFileDelivery(m *domain.MessagePayload) bool {
	if m == nil {
		return false
	}
	if m.FileAttachment != nil {
		return true
	}
	return m.GroupEnvelope != nil && m.GroupEnvelope.Message != nil && m.GroupEnvelope.Message.FileAttachment != nil
}

func retryWindowLabel(m *domain.MessagePayload) string {
	window := retryWindowMS(m)
	if window%(24*60*60*1000) == 0 {
		days := window / (24 * 60 * 60 * 1000)
		if days == 1 {
			return "24-hour"
		}
		return fmt.Sprintf("%d-day", days)
	}
	hours := window / (60 * 60 * 1000)
	return fmt.Sprintf("%d-hour", hours)
}
