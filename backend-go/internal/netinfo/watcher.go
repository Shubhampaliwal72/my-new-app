package netinfo

import (
	"context"
	"time"
)

type System struct{}

func (System) ResolveLocalIPv4() string                 { return ResolveLocalIPv4() }
func (System) GetAllAdapters() []map[string]interface{} { return GetAllAdapters() }

type Watcher struct {
	Interval time.Duration
	Resolve  func() string
}

func (w Watcher) Run(ctx context.Context, initial string, changed func(string)) {
	ticker := time.NewTicker(w.Interval)
	defer ticker.Stop()
	last := initial
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			current := w.Resolve()
			if current != "" && current != "127.0.0.1" && current != last {
				last = current
				changed(current)
			}
		}
	}
}

// PresenceSource intentionally does not trim or validate non-placeholder input;
// changing that would alter the legacy discovery identity policy.
func PresenceSource(advertised, sender string) string {
	if advertised == "" || advertised == "127.0.0.1" || advertised == "localhost" || advertised == "0.0.0.0" {
		return sender
	}
	return advertised
}
