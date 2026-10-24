package wshub

import (
	"encoding/json"
	"fmt"
	"strings"
)

func (c *Client) ReadPump() {
	defer c.Close()

	for {
		frame, err := ReadFrame(c.Bufrw.Reader)
		if err != nil {
			return
		}
		if len(frame) == 0 {
			continue
		}

		raw := string(frame)
		lines := strings.Split(raw, "\n")
		cmd := strings.TrimSpace(lines[0])

		if cmd == "CONNECT" {
			reply := []byte("CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\x00")
			select {
			case c.SendCh <- Frame{Data: reply}:
			default:
			}
		} else if cmd == "SUBSCRIBE" {
			for _, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest := strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
					c.SubsMu.Lock()
					c.Subs[dest] = true
					c.SubsMu.Unlock()
					break
				}
			}
		} else if cmd == "SEND" {
			dest := ""
			bodyIndex := -1
			for i, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest = strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
				} else if strings.TrimSpace(l) == "" {
					bodyIndex = i + 2
					break
				}
			}
			if dest != "" && bodyIndex > 0 && bodyIndex < len(lines) {
				body := strings.TrimRight(strings.Join(lines[bodyIndex:], "\n"), "\x00\r\n ")
				var payload interface{}
				if err := json.Unmarshal([]byte(body), &payload); err == nil {
					c.Hub.BroadcastTopic(dest, payload)
				} else {
					c.Hub.BroadcastTopic(dest, body)
				}
			}
		} else if strings.HasPrefix(raw, "{") {
			var payload map[string]interface{}
			if err := json.Unmarshal([]byte(raw), &payload); err == nil {
				evt, _ := payload["event"].(string)
				if evt == "" {
					evt, _ = payload["type"].(string)
				}
				dest := fmt.Sprintf("/topic/%s", evt)
				if evt == "" {
					dest = "/topic/events"
				}
				c.Hub.BroadcastTopic(dest, payload)
			}
		}
	}
}
