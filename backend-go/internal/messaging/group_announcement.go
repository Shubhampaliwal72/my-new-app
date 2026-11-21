package messaging

import (
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const groupAnnouncementCooldown = time.Minute
const groupAnnouncementMaxRunes = 2000

func lastGroupAnnouncement(record domain.GroupRecord) int64 {
	var latest int64
	for _, message := range record.Messages {
		if message.Kind == "announcement" && message.Timestamp > latest {
			latest = message.Timestamp
		}
	}
	return latest
}
