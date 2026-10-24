package wshub

import (
	"crypto/sha1"
	"encoding/base64"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"net/http"
	"strings"
)

// Minimal RFC 6455 WebSocket Handshake & Frame Writer
func (h *Hub) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	if strings.ToLower(r.Header.Get("Upgrade")) != "websocket" {
		http.Error(w, "Not a websocket handshake", http.StatusBadRequest)
		return
	}

	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" {
		http.Error(w, "Missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}

	hVal := sha1.New()
	hVal.Write([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	acceptKey := base64.StdEncoding.EncodeToString(hVal.Sum(nil))

	hijacker, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "Hijacking not supported", http.StatusInternalServerError)
		return
	}

	conn, bufrw, err := hijacker.Hijack()
	if err != nil {
		return
	}

	resp := fmt.Sprintf("HTTP/1.1 101 Switching Protocols\r\n"+
		"Upgrade: websocket\r\n"+
		"Connection: Upgrade\r\n"+
		"Sec-WebSocket-Accept: %s\r\n\r\n", acceptKey)
	_, _ = bufrw.WriteString(resp)
	_ = bufrw.Flush()

	client := &Client{
		Hub:        h,
		Conn:       conn,
		Bufrw:      bufrw,
		SendCh:     make(chan Frame, config.ClientBuffer),
		Subs:       make(map[string]bool),
		RemoteAddr: conn.RemoteAddr().String(),
	}

	h.Register <- client

	go client.WritePump()
	go client.ReadPump()
}
