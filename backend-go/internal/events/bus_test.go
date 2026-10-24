package events

import (
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func TestBoundedPublishAndCancel(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	bus := New()
	subscriber := bus.Subscribe(ctx, 1)
	if !bus.Publish(domain.Event{Destination: domain.TopicMessages}) {
		t.Fatal("first event dropped")
	}
	if bus.Publish(domain.Event{}) {
		t.Fatal("full queue did not drop")
	}
	event := <-subscriber.Events()
	if event.Destination != domain.TopicMessages {
		t.Fatal("topic changed")
	}
	cancel()
	subscriber.Close()
	if _, open := <-subscriber.Events(); open {
		t.Fatal("subscription did not close")
	}
}
