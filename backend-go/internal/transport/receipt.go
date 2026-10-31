package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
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
		if t.Security != nil {
			if err := t.Security.Bind(receipt, targetPeerID); err != nil {
				return
			}
		}

		_, address, err := t.ResolveTargetPeer(targetPeerID)
		if err != nil {
			return
		}
		conn, err := t.dial(targetPeerID, address, config.ReceiptDeadline)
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
