package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

type OutboxService struct {
	Publisher  Publisher
	Policy     BackoffPolicy
	Store      OutboxStore   `json:"-"`
	TcpService AttemptSender `json:"-"`
	NotifyCh   chan struct{} `json:"-"`
	StopCh     chan struct{} `json:"-"`
}

func NewOutboxService(store OutboxStore, tcpService AttemptSender, publisher Publisher, policy BackoffPolicy) *OutboxService {
	obs := &OutboxService{
		Store: store, Publisher: publisher, Policy: policy,
		TcpService: tcpService,
		NotifyCh:   make(chan struct{}, 1),
		StopCh:     make(chan struct{}),
	}
	go obs.Loop()
	return obs
}

func (obs *OutboxService) Trigger() {
	select {
	case obs.NotifyCh <- struct{}{}:
	default:
	}
}

func (obs *OutboxService) Stop() {
	select {
	case <-obs.StopCh:
	default:
		close(obs.StopCh)
	}
}

func (obs *OutboxService) Loop() {
	ticker := time.NewTicker(config.OutboxPeriod)
	defer ticker.Stop()

	for {
		select {
		case <-obs.StopCh:
			return
		case <-ticker.C:
			obs.ProcessOutbox()
		case <-obs.NotifyCh:
			obs.ProcessOutbox()
		}
	}
}

// Scans only memory and enqueues: no scan lock and no direct network path.
func (obs *OutboxService) ProcessOutbox() {
	now := time.Now().UnixMilli()
	var pending []*domain.MessagePayload
	state := obs.Store.View()
	state.Mu.RLock()
	for _, list := range state.Messages {
		for _, m := range list {
			if domain.IsConversationMessage(m) && m.Outgoing && domain.IsPending(m.Status) {
				copy := *m
				pending = append(pending, &copy)
			}
		}
	}
	state.Mu.RUnlock()
	for _, m := range pending {
		if m.CreatedAt > 0 && now-m.CreatedAt > config.OutboxExpiryMS {
			m.Status = "FAILED"
			m.ErrorMessage = "Couldn't reach peer after 2 minutes of retries."
			obs.Store.UpdateMessage(m)
			obs.Publisher.BroadcastTopic("/topic/messages", m)
			continue
		}
		if m.NextRetryTime > now {
			continue
		}
		target := m.TargetPeerID
		if target == "" {
			target = m.To
			m.TargetPeerID = target
		}
		peer, exists := state.PeerRegistry.Lookup(target)
		if !exists || !domain.IsOnline(peer.Status) {
			m.NextRetryTime = now + config.OfflineRetryMS
			obs.Store.UpdateMessage(m)
			continue
		}
		obs.TcpService.EnqueueMessage(m, nil)
	}
}

type OutboxStore interface {
	View() *domain.State
	UpdateMessage(*domain.MessagePayload)
	SetPeerOffline(string)
}
type AttemptSender interface {
	EnqueueMessage(*domain.MessagePayload, *diagnostics.Trace) bool
}
