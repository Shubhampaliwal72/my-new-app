package events

import (
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
)

type Bus struct {
	mu            sync.RWMutex
	subscriptions map[*Subscription]struct{}
}

type Subscription struct {
	bus    *Bus
	events chan domain.Event
	once   sync.Once
}

func New() *Bus { return &Bus{subscriptions: make(map[*Subscription]struct{})} }

func (b *Bus) Subscribe(ctx context.Context, capacity int) *Subscription {
	subscription := &Subscription{bus: b, events: make(chan domain.Event, capacity)}
	b.mu.Lock()
	b.subscriptions[subscription] = struct{}{}
	b.mu.Unlock()
	if ctx.Done() != nil {
		go func() { <-ctx.Done(); subscription.Close() }()
	}
	return subscription
}

func (s *Subscription) Events() <-chan domain.Event { return s.events }
func (s *Subscription) Close() {
	s.once.Do(func() { s.bus.mu.Lock(); delete(s.bus.subscriptions, s); close(s.events); s.bus.mu.Unlock() })
}

func (b *Bus) Publish(event domain.Event) bool {
	b.mu.RLock()
	defer b.mu.RUnlock()
	accepted := true
	for subscription := range b.subscriptions {
		select {
		case subscription.events <- event:
		default:
			accepted = false
		}
	}
	return accepted
}
