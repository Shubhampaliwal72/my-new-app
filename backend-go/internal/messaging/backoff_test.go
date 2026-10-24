package messaging

import (
	"testing"
	"time"
)

func TestFixedBackoffSchedule(t *testing.T) {
	policy := FixedBackoff{}
	for _, row := range []struct {
		attempt int
		delay   time.Duration
	}{{0, 500 * time.Millisecond}, {1, 500 * time.Millisecond}, {2, time.Second}, {3, 2 * time.Second}, {4, 5 * time.Second}, {100, 5 * time.Second}} {
		if got := policy.Delay(row.attempt); got != row.delay {
			t.Fatalf("attempt %d: %s != %s", row.attempt, got, row.delay)
		}
	}
}
