package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"time"
)

type BackoffPolicy interface{ Delay(int) time.Duration }
type FixedBackoff struct{}

func (FixedBackoff) Delay(attempt int) time.Duration {
	switch {
	case attempt == 2:
		return config.BackoffSecond
	case attempt == 3:
		return config.BackoffThird
	case attempt >= 4:
		return config.BackoffLater
	default:
		return config.BackoffFirst
	}
}
