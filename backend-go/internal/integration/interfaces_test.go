package integration

import (
	"errors"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/messaging"
	"github.com/yourname/messenger-backend/internal/storage"
	"github.com/yourname/messenger-backend/internal/transport"
	"testing"
	"time"
)

func TestConsumerSubstitutionAndOutboxBackoffInjection(t *testing.T) {
	repo := &memoryRepository{State: domain.State{PeerRegistry: domain.PeerRegistry{Peers: map[string]*domain.Peer{"peer": {ID: "peer", Status: domain.Online}}}, Messages: make(map[string][]*domain.MessagePayload)}}
	network := &networkDouble{}
	presence := &discoveryDouble{}
	facade := &app.Service{Store: repo, Discovery: presence}
	facade.UpdateProfile(app.ProfileUpdate{DisplayName: "Unit test"})
	if repo.saves != 1 || len(presence.announcements) != 1 {
		t.Fatal("facade did not use injected repository/discovery")
	}
	message := &domain.MessagePayload{ID: "pending", Outgoing: true, Status: domain.Sending, TargetPeerID: "peer", AttemptCount: 1, CreatedAt: time.Now().UnixMilli()}
	repo.AddMessage("peer", message)
	outbox := &messaging.OutboxService{Store: repo, TcpService: network, Publisher: network, Policy: network}
	outbox.ProcessOutbox()
	if network.attempts != 1 || len(network.backoffCalls) != 0 || len(network.events) != 0 {
		t.Fatal("scanner must enqueue only; the per-peer sender owns retry and publication")
	}
	network.failure = errors.New("simulated offline connection")
	service := messaging.New(config.New("test"), repo, network, newDiagnosticLog(), network, network)
	done, delay := service.DeliverMessage(message, service.Diagnostics.Begin(message.ID, "message", "sender", "TCP", "peer"))
	if done || delay != 37*time.Millisecond || len(network.backoffCalls) != 1 || network.backoffCalls[0] != 2 {
		t.Fatal("per-peer delivery did not use its injected retry policy")
	}
	collector := &diagnostics.Collector{Ports: diagnostics.Ports{DiscoveryPort: config.DefaultDiscoveryPort}, Store: repo, Discovery: presence, Pool: network, Transport: network, Hub: network, Log: newDiagnosticLog(), Adapters: func() []map[string]interface{} { return nil }}
	snapshot := collector.Collect()
	if snapshot["pooledConnectionsCount"] != 2 || snapshot["wsConnectedClients"] != 1 || snapshot["tcpBound"] != true {
		t.Fatal("collector did not use injected sources")
	}
	t.Log("In-memory interface substitution test only; no LAN or performance observation.")
}

// The same test doubles satisfy the narrow capabilities embedded by each consumer.
var (
	_ messaging.MessageStore      = (*memoryRepository)(nil)
	_ messaging.OutboxStore       = (*memoryRepository)(nil)
	_ discovery.PeerStore         = (*memoryRepository)(nil)
	_ discovery.LearningStore     = (*memoryRepository)(nil)
	_ transport.PeerStore         = (*memoryRepository)(nil)
	_ app.Repository              = (*memoryRepository)(nil)
	_ diagnostics.StoreSource     = (*memoryRepository)(nil)
	_ messaging.Network           = (*networkDouble)(nil)
	_ messaging.AttemptSender     = (*networkDouble)(nil)
	_ messaging.BackoffPolicy     = (*networkDouble)(nil)
	_ messaging.Publisher         = (*networkDouble)(nil)
	_ discovery.Publisher         = (*networkDouble)(nil)
	_ storage.Publisher           = (*networkDouble)(nil)
	_ storage.PoolLifecycle       = (*networkDouble)(nil)
	_ storage.RetryTrigger        = (*networkDouble)(nil)
	_ storage.Prewarmer           = (*TCPMessaging)(nil)
	_ diagnostics.PoolSource      = (*networkDouble)(nil)
	_ diagnostics.TransportSource = (*networkDouble)(nil)
	_ diagnostics.HubSource       = (*networkDouble)(nil)
	_ diagnostics.DiscoverySource = (*discoveryDouble)(nil)
	_ transport.Stopper           = (*networkDouble)(nil)
)
