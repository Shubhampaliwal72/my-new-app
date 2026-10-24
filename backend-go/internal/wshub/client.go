package wshub

import (
	"bufio"
	"github.com/yourname/messenger-backend/internal/config"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

type Client struct {
	Hub        *Hub              `json:"-"`
	Conn       net.Conn          `json:"-"`
	Bufrw      *bufio.ReadWriter `json:"-"`
	SendCh     chan Frame        `json:"-"`
	SubsMu     sync.RWMutex      `json:"-"`
	Subs       map[string]bool   `json:"-"`
	RemoteAddr string            `json:"-"`
	Closed     atomic.Bool       `json:"-"`
}

func (c *Client) WritePump() {
	ticker := time.NewTicker(config.WSHeartbeat)
	defer func() {
		ticker.Stop()
		c.Close()
	}()

	for {
		select {
		case msg, ok := <-c.SendCh:
			if !ok {
				return
			}
			_ = c.Conn.SetWriteDeadline(time.Now().Add(config.WSWriteDeadline))
			if err := WriteFrame(c.Conn, msg.Data); err != nil {
				if msg.Trace != nil {
					msg.Trace.Failure(err)
				}
				return
			}
			if msg.Trace != nil {
				msg.Trace.Mark("websocket_written", c.RemoteAddr)
			}
		case <-ticker.C:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(config.WSWriteDeadline))
			if err := WriteFrame(c.Conn, []byte("\n")); err != nil {
				return
			}
		}
	}
}

// KNOWN-DEFECT: send-channel close can race hub fanout before unregister is consumed (fix in Step 3).
func (c *Client) Close() {
	if c.Closed.CompareAndSwap(false, true) {
		select {
		case c.Hub.Unregister <- c:
		default:
		}
		close(c.SendCh)
		_ = c.Conn.Close()
	}
}
