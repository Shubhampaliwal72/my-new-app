package integration

import (
	"bufio"
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"testing"
)

func TestGroupOfferToOldPeerNeverBecomesDirectChat(t *testing.T) {
	_, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	frames := make(chan MessagePayload, 2)
	go func() {
		for i := 0; i < 2; i++ {
			conn, err := listener.Accept()
			if err != nil {
				return
			}
			line, _ := bufio.NewReader(conn).ReadBytes('\n')
			var frame MessagePayload
			_ = json.Unmarshal(line, &frame)
			frames <- frame
			_, _ = conn.Write([]byte("{\"type\":\"PONG\",\"status\":\"OK\"}\n"))
			_ = conn.Close()
		}
	}()
	m := &MessagePayload{ID: "group-probe", Type: "PROBE", Body: domain.GroupOffer, TargetPeerID: listener.Addr().String(), GroupEnvelope: &domain.GroupEnvelope{GroupID: "group", Kind: "invite"}}
	if err = sender.AttemptDirectSend(m); err == nil {
		t.Fatal("old peer PONG incorrectly treated as group delivery")
	}
	for i := 0; i < 2; i++ {
		frame := <-frames
		if frame.Type != "PROBE" || domain.IsConversationMessage(&frame) {
			t.Fatal("old peer would store an unsupported group as a direct message")
		}
	}
}
