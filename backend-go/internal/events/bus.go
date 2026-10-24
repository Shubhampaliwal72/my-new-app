package events

import (
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
)

type Bus struct {
	mu            sync.RWMutex
	subscriptions map[*Subscription]struct{}
	observer      TraceProvider
}

type TraceProvider interface {
	Lookup(interface{}) domain.Trace
}

func (b *Bus) SetObserver(observer TraceProvider) { b.mu.Lock(); b.observer = observer; b.mu.Unlock() }

// BroadcastTopic retains the old enqueue trace phases around the same bounded queue.
func (b *Bus) BroadcastTopic(destination string, payload interface{}) {
	b.mu.RLock()
	observer := b.observer
	b.mu.RUnlock()
	var trace domain.Trace = domain.NoTrace{}
	if observer != nil {
		trace = observer.Lookup(payload)
	}
	trace.Mark("websocket_enqueue_attempt", destination)
	if b.Publish(domain.Event{Destination: destination, Payload: payload}) {
		trace.Mark("websocket_enqueued", destination)
	} else {
		trace.Mark("websocket_dropped", "hub buffer 512 full")
	}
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
