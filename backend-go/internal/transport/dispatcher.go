package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

type OutboundTask struct {
	Message      *domain.MessagePayload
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
	InFlight  map[string]bool
	Busy      map[string]bool
	Tm        *Service                      `json:"-"`
	Mu        sync.Mutex                    `json:"-"`
	PeerChans map[string]chan *OutboundTask `json:"-"`
}

func NewDispatcher(tm *Service) *Dispatcher {
	return &Dispatcher{
		Tm:       tm,
		InFlight: make(map[string]bool), Busy: make(map[string]bool),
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

// Workers observe service stop; full lifecycle joining belongs to checkpoint 3C.
func (pd *Dispatcher) Worker(peer string, ch chan *OutboundTask) {
	for {
		select {
		case <-pd.Tm.StopChan:
			return
		case task := <-ch:
			if task.Message == nil {
				msg, err := pd.Tm.Sender.SendDirect(task.MsgID, task.TargetPeerID, task.Body, task.MsgType, task.TRestRecv, task.Trace)
				if task.ResultCh != nil {
					task.ResultCh <- &SendMessageResult{Msg: msg, Err: err}
				}
				continue
			}
			pd.Mu.Lock()
			pd.Busy[peer] = true
			pd.Mu.Unlock()
			for {
				done, delay := pd.Tm.Sender.DeliverMessage(task.Message, task.Trace)
				if done {
					break
				}
				timer := time.NewTimer(delay)
				select {
				case <-pd.Tm.StopChan:
					timer.Stop()
					return
				case <-timer.C:
				}
			}
			pd.Mu.Lock()
			delete(pd.InFlight, task.Message.ID)
			delete(pd.Busy, peer)
			pd.Mu.Unlock()
		}
	}
}
func (t *Service) EnqueueMessage(m *domain.MessagePayload, trace *diagnostics.Trace) bool {
	if trace == nil {
		trace = t.Diagnostics.Begin(m.ID, "message", "sender", "TCP", m.TargetPeerID)
	}
	lane := m.TargetPeerID
	if peer, _, err := t.ResolveTargetPeer(lane); err == nil {
		lane = peer.ID
	}
	ch := t.PeerDispatcher.GetOrCreatePeerChan(lane)
	pd := t.PeerDispatcher
	pd.Mu.Lock()
	defer pd.Mu.Unlock()
	if pd.InFlight[m.ID] {
		return true
	}
	copy := *m
	select {
	case <-t.StopChan:
		return false
	default:
	}
	select {
	case ch <- &OutboundTask{Message: &copy, Trace: trace}:
		pd.InFlight[m.ID] = true
		return true
	default:
		return false
	}
}
func (pd *Dispatcher) IsBusy(peer string) bool {
	pd.Mu.Lock()
	defer pd.Mu.Unlock()
	return pd.Busy[peer]
}
