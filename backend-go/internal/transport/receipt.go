package transport

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strconv"
	"strings"
	"time"
)

func (t *Service) SendReadReceipt(targetPeerID, messageID string) {
	go func() {
		self := t.Store.GetSelfPeer()
		receipt := &domain.MessagePayload{
			ID:           messageID,
			TCPPort:      self.TCPPort,
			SenderPeerID: self.ID,
			Type:         "READ_RECEIPT",
			From:         self.ID,
			To:           targetPeerID,
			Timestamp:    time.Now().UnixMilli(),
		}

		t.Store.View().PeerMu.RLock()
		peer, exists := t.Store.View().Peers[targetPeerID]
		t.Store.View().PeerMu.RUnlock()

		targetIP := ""
		targetPort := 8889
		if exists && peer != nil {
			targetIP = peer.IPAddress
			targetPort = peer.TCPPort
		} else {
			parts := strings.Split(targetPeerID, ":")
			if len(parts) == 2 {
				targetIP = parts[0]
				if p, err := strconv.Atoi(parts[1]); err == nil && p > 0 {
					targetPort = p
				}
			}
		}

		if targetIP == "" {
			return
		}

		conn, err := net.DialTimeout("tcp", fmt.Sprintf("%s:%d", targetIP, targetPort), config.ReceiptDeadline)
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(config.ReceiptDeadline))

		data, err := protocol.EncodeFrame(receipt)
		if err == nil {
			_, _ = conn.Write(data)
		}
	}()
}
