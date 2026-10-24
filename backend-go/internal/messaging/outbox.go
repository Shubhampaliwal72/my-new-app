package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"strings"
	"sync"
	"time"
)

type OutboxService struct {
	Publisher  Publisher
	Policy     BackoffPolicy
	Store      OutboxStore   `json:"-"`
	TcpService AttemptSender `json:"-"`
	NotifyCh   chan struct{} `json:"-"`
	StopCh     chan struct{} `json:"-"`
	Mu         sync.Mutex    `json:"-"`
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

func (obs *OutboxService) ProcessOutbox() {
	// KNOWN-DEFECT: scan mutex spans network attempts and peers run serially (fix in Step 3)
	obs.Mu.Lock()
	defer obs.Mu.Unlock()

	now := time.Now().UnixMilli()
	var pending []*domain.MessagePayload

	obs.Store.View().Mu.RLock()
	for _, msgs := range obs.Store.View().Messages {
		for _, m := range msgs {
			if m != nil && m.Outgoing && (domain.IsPending(m.Status)) {
				pending = append(pending, m)
			}
		}
	}
	obs.Store.View().Mu.RUnlock()

	for _, m := range pending {
		// Requirement 1c: After 2 minutes, mark failed and keep it for manual retry
		if m.CreatedAt > 0 && now-m.CreatedAt > config.OutboxExpiryMS {
			m.Status = "FAILED"
			m.ErrorMessage = "Couldn't reach peer after 2 minutes of retries."
			obs.Store.UpdateMessage(m)
			obs.Publisher.BroadcastTopic("/topic/messages", m)
			continue
		}

		// Wait until NextRetryTime
		if m.NextRetryTime > 0 && now < m.NextRetryTime {
			continue
		}

		targetPeerID := m.TargetPeerID
		if targetPeerID == "" {
			targetPeerID = m.To
		}

		// Check if target peer is online
		obs.Store.View().PeerMu.RLock()
		peer, exists := obs.Store.View().Peers[targetPeerID]
		if !exists {
			cleanIP := strings.Split(targetPeerID, ":")[0]
			for _, p := range obs.Store.View().Peers {
				if p.IPAddress == cleanIP {
					peer = p
					exists = true
					break
				}
			}
		}
		isOnline := exists && peer != nil && domain.IsOnline(peer.Status)
		obs.Store.View().PeerMu.RUnlock()

		if !isOnline {
			// Delay check while peer is offline
			m.NextRetryTime = now + config.OfflineRetryMS
			obs.Store.UpdateMessage(m)
			continue
		}

		m.AttemptCount++
		// Requirement 1b: Backoff: ~0.5s, 1s, 2s, then every 5s
		m.NextRetryTime = now + obs.Policy.Delay(m.AttemptCount).Milliseconds()

		err := obs.TcpService.AttemptDirectSend(m)
		if err == nil {
			m.Status = "DELIVERED"
			m.ErrorMessage = ""
			obs.Store.UpdateMessage(m)
			obs.Publisher.BroadcastTopic("/topic/messages", m)
			log.Printf("[Outbox] Message %s delivered to %s on attempt %d", m.ID, targetPeerID, m.AttemptCount)
		} else {
			m.ErrorMessage = err.Error()
			obs.Store.UpdateMessage(m)
			if strings.Contains(err.Error(), "refused") || strings.Contains(err.Error(), "timeout") {
				obs.Store.SetPeerOffline(targetPeerID)
			}
		}
	}
}

type OutboxStore interface {
	View() *domain.State
	UpdateMessage(*domain.MessagePayload)
	SetPeerOffline(string)
}
type AttemptSender interface {
	AttemptDirectSend(*domain.MessagePayload) error
}
