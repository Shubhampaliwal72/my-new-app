package integration

import (
	"bufio"
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"regexp"
	"testing"
	"time"
)

func normalizedWire(data []byte) []byte {
	text := regexp.MustCompile(`127\.0\.0\.1:\d+`).ReplaceAllString(string(data), "127.0.0.1:<port>")
	for _, key := range []string{"timestamp", "createdAt", "nextRetryTime", "tcpPort"} {
		text = regexp.MustCompile(`"`+key+`":\d+`).ReplaceAllString(text, `"`+key+`":0`)
	}
	return []byte(text)
}

func TestContractOutboundTCP(t *testing.T) {
	for _, kind := range []string{"message", "typing", "receipt", "heartbeat"} {
		t.Run(kind, func(t *testing.T) {
			store, tm, _, _, _ := setupTestInstance(t)
			defer tm.Stop()
			store.Mu.Lock()
			store.Profile.DisplayName = "Contract Station"
			store.Mu.Unlock()
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer listener.Close()
			captured := make(chan []byte, 1)
			go func() {
				conn, err := listener.Accept()
				if err != nil {
					return
				}
				defer conn.Close()
				conn.SetDeadline(time.Now().Add(3 * time.Second))
				data, err := bufio.NewReader(conn).ReadBytes('\n')
				if err != nil {
					return
				}
				captured <- data
				if kind != "receipt" {
					var sent MessagePayload
					json.Unmarshal(data, &sent)
					conn.Write(protocol.ACK(sent.ID, "DELIVERED"))
				}
			}()
			target := listener.Addr().String()
			switch kind {
			case "receipt":
				tm.SendReadReceipt(target, "contract-receipt")
			case "heartbeat":
				pc, err := tm.Pool.GetOrCreate("", target)
				if err != nil {
					t.Fatal(err)
				}
				pc.Mu.Lock()
				pc.LastUsedAt = time.Now().Add(-10 * time.Second)
				pc.Mu.Unlock()
				tm.Pool.CheckHeartbeats()
			default:
				messageType := "text"
				if kind == "typing" {
					messageType = "TYPING"
				}
				if _, err := tm.SendMessage("contract-outbound", target, "contract body", messageType); err != nil {
					t.Fatal(err)
				}
			}
			select {
			case data := <-captured:
				contractGolden(t, "tcp-outbound-"+kind, normalizedWire(data))
			case <-time.After(4 * time.Second):
				t.Fatal("outbound frame missing")
			}
		})
	}
}
