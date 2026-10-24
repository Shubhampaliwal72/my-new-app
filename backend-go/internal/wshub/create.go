package wshub

import (
	"context"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
)

type TraceProvider interface {
	Lookup(interface{}) domain.Trace
}
type Frame struct {
	Data  []byte       `json:"-"`
	Trace domain.Trace `json:"-"`
}

func New(ctx context.Context, bus *events.Bus) *Hub {
	subscription := bus.Subscribe(ctx, config.HubBuffer)
	h := &Hub{Bus: bus, Clients: make(map[*Client]bool), Register: make(chan *Client, config.HubControlBuffer), Unregister: make(chan *Client, config.HubControlBuffer), BroadcastCh: subscription.Events()}
	go h.Run(ctx)
	return h
}
