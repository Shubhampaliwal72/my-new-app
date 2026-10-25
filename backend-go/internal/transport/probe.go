package transport

import (
	"bufio"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strconv"
	"time"
)

func ProbeTCP(ip string, port int, timeout time.Duration, self *domain.Peer, instanceID string) (bool, string) {
	if self == nil || ip == "" {
		return false, ""
	}
	dialer := net.Dialer{Timeout: timeout}
	conn, err := dialer.Dial("tcp", net.JoinHostPort(ip, strconv.Itoa(port)))
	if err != nil {
		return false, ""
	}
	defer conn.Close()
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
	}
	_ = conn.SetDeadline(time.Now().Add(timeout))

	payload := domain.MessagePayload{
		ID:           instanceID,
		Type:         "PING",
		From:         self.DisplayName,
		DisplayName:  self.DisplayName,
		SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
		AdvertisedIP: self.IPAddress,
		TCPPort:      self.TCPPort,
		Timestamp:    time.Now().UnixMilli(),
	}
	bytes, err := protocol.EncodeFrame(payload)
	if err != nil {
		return false, ""
	}
	if _, err := conn.Write(bytes); err != nil {
		return false, ""
	}
	ack, err := bufio.NewReader(conn).ReadBytes('\n')
	if err != nil || len(ack) == 0 {
		return false, ""
	}
	var reply domain.MessagePayload
	name := ""
	if json.Unmarshal(ack, &reply) != nil || reply.Type != "PONG" {
		return false, ""
	}
	{
		name = reply.DisplayName
		if name == "" {
			name = reply.From
		}
	}
	return true, name
}
