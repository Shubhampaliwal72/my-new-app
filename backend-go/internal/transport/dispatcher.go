package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

type OutboundTask struct {
	Trace        *diagnostics.Trace      `json:"-"`
	MsgID        string                  `json:"-"`
	TargetPeerID string                  `json:"-"`
	Body         string                  `json:"-"`
	MsgType      string                  `json:"-"`
	TRestRecv    time.Time               `json:"-"`
	ResultCh     chan *SendMessageResult `json:"-"`
}

type SendMessageResult struct {
	Msg *domain.MessagePayload `json:"-"`
	Err error                  `json:"-"`
}

type Dispatcher struct {
	Tm        *Service                      `json:"-"`
	Mu        sync.Mutex                    `json:"-"`
	PeerChans map[string]chan *OutboundTask `json:"-"`
}

func NewDispatcher(tm *Service) *Dispatcher {
	return &Dispatcher{
		Tm:        tm,
		PeerChans: make(map[string]chan *OutboundTask),
	}
}

func (pd *Dispatcher) GetOrCreatePeerChan(targetPeerID string) chan *OutboundTask {
	pd.Mu.Lock()
	defer pd.Mu.Unlock()

	cleanID := targetPeerID
	if ch, ok := pd.PeerChans[cleanID]; ok {
		return ch
	}
	ch := make(chan *OutboundTask, config.DispatcherBuffer)
	pd.PeerChans[cleanID] = ch
	go pd.Worker(cleanID, ch)
	return ch
}

// KNOWN-DEFECT: dispatcher channels are not closed by Stop (fix in Step 3).
func (pd *Dispatcher) Worker(peerID string, ch chan *OutboundTask) {
	for task := range ch {
		msg, err := pd.Tm.Sender.SendDirect(task.MsgID, task.TargetPeerID, task.Body, task.MsgType, task.TRestRecv, task.Trace)
		if task.ResultCh != nil {
			task.ResultCh <- &SendMessageResult{Msg: msg, Err: err}
		}
	}
}
