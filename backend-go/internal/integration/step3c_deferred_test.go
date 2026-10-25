//go:build step3_reproduce

package integration

import (
	"bufio"
	"bytes"
	"context"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
	"net"
	"os"
	"os/exec"
	"testing"
	"time"
)

func Test3CFrame64BitLength(t *testing.T) {
	payload := bytes.Repeat([]byte("x"), 70000)
	var buffer bytes.Buffer
	if err := writeWSFrame(&buffer, payload); err != nil {
		t.Fatal(err)
	}
	got, err := readWSFrame(bufio.NewReader(&buffer))
	if err != nil || !bytes.Equal(got, payload) {
		t.Fatalf("j: 64-bit length decoded %d bytes, want %d: %v", len(got), len(payload), err)
	}
}
func Test3CClosedSendChannel(t *testing.T) {
	if os.Getenv("LYMORA_CHANNEL_RACE_CHILD") == "1" {
		bus := events.New()
		sub := bus.Subscribe(context.Background(), 512)
		hub := &WSHub{Bus: bus, Clients: make(map[*WSClient]bool), Register: make(chan *WSClient, 64), Unregister: make(chan *WSClient, 64), BroadcastCh: sub.Events()}
		local, remote := net.Pipe()
		defer remote.Close()
		client := &WSClient{Hub: hub, Conn: local, SendCh: make(chan wsDiagnosticFrame, 1), Subs: make(map[string]bool)}
		hub.Clients[client] = true
		for i := 0; i < 64; i++ {
			hub.Unregister <- &WSClient{}
		}
		client.Close()
		bus.Publish(domain.Event{Destination: "/topic/messages", Payload: map[string]bool{"test": true}})
		go hub.Run(context.Background())
		time.Sleep(100 * time.Millisecond)
		return
	}
	exe, _ := os.Executable()
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, exe, "-test.run", "^Test3CClosedSendChannel$", "-test.timeout", "1s")
	cmd.Env = append(os.Environ(), "LYMORA_CHANNEL_RACE_CHILD=1")
	output, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("j: closed-channel fanout crashed its isolated subprocess: %s", output)
	}
}
