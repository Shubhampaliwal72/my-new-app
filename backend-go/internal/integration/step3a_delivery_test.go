package integration

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/messaging"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"testing"
	"time"
)

func Test3AAcknowledgementRejectsWrongTypeOrID(t *testing.T) {
	for _, reply := range []string{
		"{\"protocolVersion\":2,\"type\":\"ACK\",\"id\":\"wrong\",\"status\":\"DELIVERED\"}\n",
		"{\"protocolVersion\":2,\"type\":\"PONG\",\"id\":\"expected\",\"status\":\"DELIVERED\"}\n",
		"not-json\n",
	} {
		t.Run(reply, func(t *testing.T) {
			_, sender, _, _, _ := setupTestInstance(t)
			defer sender.Stop()
			local, remote := net.Pipe()
			defer remote.Close()
			go func() { bufio.NewReader(remote).ReadBytes('\n'); fmt.Fprint(remote, reply) }()
			pc := &PooledConn{Conn: local, Reader: bufio.NewReader(local), IsAlive: true}
			payload, _ := protocol.EncodeFrame(&MessagePayload{ID: "expected", Type: "text"})
			accepted, err := sender.Transport.SendOnPooledConn(pc, payload, sender.Diagnostics.Begin("expected", "message", "sender", "TCP", "peer"))
			if accepted || err == nil {
				t.Fatal("c: unrelated or malformed line accepted as a delivery ACK")
			}
		})
	}
}
func Test3ATypingReceiverDoesNotSendACK(t *testing.T) {
	_, receiver, _, _, port := setupTestInstance(t)
	defer receiver.Stop()
	c, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	fmt.Fprintln(c, "{\"protocolVersion\":2,\"id\":\"typing\",\"type\":\"TYPING\",\"from\":\"peer\",\"senderPeerId\":\"127.0.0.1:12345\",\"tcpPort\":12345,\"body\":\"true\"}")
	c.SetReadDeadline(time.Now().Add(100 * time.Millisecond))
	line, err := bufio.NewReader(c).ReadBytes('\n')
	if err == nil || len(line) > 0 {
		t.Fatalf("c: typing must have no ACK, got %q", line)
	}
}

type receiveGate struct {
	*messaging.Service
	gate chan struct{}
}

func (r *receiveGate) ReceiveMessage(m MessagePayload, ip string, self *Peer, trace *diagnostics.Trace) {
	<-r.gate
	r.Service.ReceiveMessage(m, ip, self, trace)
}
func Test3AReceiverStoresBeforeACK(t *testing.T) {
	store, receiver, _, _, port := setupTestInstance(t)
	defer receiver.Stop()
	gate := make(chan struct{})
	defer close(gate)
	receiver.Transport.Receiver = &receiveGate{receiver.Service, gate}
	c, err := net.Dial("tcp", fmt.Sprintf("127.0.0.1:%d", port))
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	fmt.Fprintln(c, "{\"protocolVersion\":2,\"id\":\"memory-before-ack\",\"type\":\"text\",\"from\":\"peer\",\"senderPeerId\":\"127.0.0.1:12345\",\"tcpPort\":12345,\"body\":\"memory\"}")
	c.SetReadDeadline(time.Now().Add(time.Second))
	line, err := bufio.NewReader(c).ReadBytes('\n')
	if err != nil {
		t.Fatal(err)
	}
	var ack map[string]interface{}
	json.Unmarshal(line, &ack)
	store.Mu.RLock()
	defer store.Mu.RUnlock()
	for _, messages := range store.Messages {
		for _, m := range messages {
			if m.ID == "memory-before-ack" {
				return
			}
		}
	}
	t.Fatal("f: delivery ACK arrived before memory insertion")
}
