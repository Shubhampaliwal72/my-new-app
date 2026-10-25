package integration

import (
	"bufio"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"testing"
	"time"
)

func TestTextOnlyPeerNeverReceivesRawFileBytes(t *testing.T) {
	store, sender, _, _, _ := setupTestInstance(t)
	defer sender.Stop()
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	binary := make(chan int, 1)
	go func() {
		conn, err := listener.Accept()
		if err != nil {
			return
		}
		defer conn.Close()
		conn.SetDeadline(time.Now().Add(2 * time.Second))
		reader := bufio.NewReader(conn)
		reader.ReadBytes('\n')
		frame, _ := protocol.EncodeFrame(&MessagePayload{Type: "PONG", Status: "OK"})
		conn.Write(frame)
		data, _ := reader.ReadBytes('\n')
		binary <- len(data)
	}()
	meta, err := store.SaveAttachment(domain.FileAttachment{ID: strings.Repeat("c", 32), Name: "compat.txt", Type: "text/plain", Size: 5}, strings.NewReader("Hello"))
	if err != nil {
		t.Fatal(err)
	}
	target := listener.Addr().String()
	if _, err = sender.Service.SendAttachment("unsupported-file", target, meta); err != nil {
		t.Fatal(err)
	}
	waitForFileMessage(t, store, target, "unsupported-file", "FAILED")
	select {
	case size := <-binary:
		if size != 0 {
			t.Fatal("sent binary to a text-only peer")
		}
	case <-time.After(3 * time.Second):
		t.Fatal("compatibility fixture did not finish")
	}
}
