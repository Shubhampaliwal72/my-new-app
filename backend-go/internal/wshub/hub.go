package wshub

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
	"log"
	"sync"
)

type Hub struct {
	Bus         *events.Bus
	Diagnostics TraceProvider       `json:"-"`
	Mu          sync.RWMutex        `json:"-"`
	Clients     map[*Client]bool    `json:"-"`
	Register    chan *Client        `json:"-"`
	Unregister  chan *Client        `json:"-"`
	BroadcastCh <-chan domain.Event `json:"-"`
}

func (h *Hub) Run(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		case client := <-h.Register:
			h.Mu.Lock()
			h.Clients[client] = true
			h.Mu.Unlock()

		case client := <-h.Unregister:
			h.Mu.Lock()
			delete(h.Clients, client)
			h.Mu.Unlock()

		case msg, open := <-h.BroadcastCh:
			if !open {
				return
			}
			var trace domain.Trace = domain.NoTrace{}
			if h.Diagnostics != nil {
				trace = h.Diagnostics.Lookup(msg.Payload)
			}
			trace.Mark("websocket_hub_dequeued", msg.Destination)
			jsonBytes, err := json.Marshal(msg.Payload)
			if err != nil {
				continue
			}
			stompFrame := []byte(fmt.Sprintf("MESSAGE\ndestination:%s\n\n%s\x00", msg.Destination, string(jsonBytes)))

			h.Mu.RLock()
			for client := range h.Clients {
				client.SubsMu.RLock()
				isSub := client.Subs[msg.Destination] || len(client.Subs) == 0
				client.SubsMu.RUnlock()

				if isSub {
					select {
					case client.SendCh <- Frame{Data: stompFrame, Trace: trace}:
						trace.Mark("websocket_client_queued", client.RemoteAddr)
					default:
						log.Printf("[Hub] Dropping slow client %s: buffer full", client.RemoteAddr)
						go client.Close()
					}
				}
			}
			h.Mu.RUnlock()
		}
	}
}

func (h *Hub) BroadcastTopic(dest string, payload interface{}) {
	var trace domain.Trace = domain.NoTrace{}
	if h.Diagnostics != nil {
		trace = h.Diagnostics.Lookup(payload)
	}
	trace.Mark("websocket_enqueue_attempt", dest)
	if h.Bus.Publish(domain.Event{Destination: dest, Payload: payload}) {
		trace.Mark("websocket_enqueued", dest)
	} else {
		trace.Mark("websocket_dropped", "hub buffer 512 full")
	}
}

func (h *Hub) GetConnectedClientsCount() int {
	h.Mu.RLock()
	defer h.Mu.RUnlock()
	return len(h.Clients)
}
