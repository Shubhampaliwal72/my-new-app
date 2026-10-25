package transport

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// Legacy synchronous capability is bounded; HTTP acceptance uses EnqueueMessage.
func (t *Service) DispatchMessage(msgID, targetPeerID, body, msgType string, tRestRecv time.Time, trace *diagnostics.Trace) (*domain.MessagePayload, error) {
	// Dispatch through per-peer sequential queue
	ch := t.PeerDispatcher.GetOrCreatePeerChan(targetPeerID)
	resultCh := make(chan *SendMessageResult, 1)
	task := &OutboundTask{
		Trace:        trace,
		MsgID:        msgID,
		TargetPeerID: targetPeerID,
		Body:         body,
		MsgType:      msgType,
		TRestRecv:    tRestRecv,
		ResultCh:     resultCh,
	}

	trace.Mark("queue_wait_started", "per-peer dispatcher capacity 64")
	select {
	case ch <- task:
		trace.Mark("queued", "waiting for sequential peer worker")
		select {
		case res := <-resultCh:
			return res.Msg, res.Err
		case <-t.StopChan:
			return nil, fmt.Errorf("sender stopped")
		case <-time.After(config.DispatcherAdmission):
			return nil, fmt.Errorf("delivery result timeout")
		}
	case <-time.After(config.DispatcherAdmission):
		return nil, fmt.Errorf("outbound queue for peer %s is saturated", targetPeerID)
	}
}
