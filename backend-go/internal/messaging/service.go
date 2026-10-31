package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/security"
	"sync"
	"time"
)

type Publisher interface{ BroadcastTopic(string, interface{}) }
type StateStore interface{ View() *domain.State }
type MessageRepository interface {
	GetMessages(string) []*domain.MessagePayload
	AddMessage(string, *domain.MessagePayload)
	InsertMemory(string, *domain.MessagePayload) bool
	PublishStored(*domain.MessagePayload)
	UpdateMessage(*domain.MessagePayload)
	RecordHopTiming(domain.HopTimings)
}
type ControlRepository interface {
	MarkRead(string)
	ClearMessages(string)
}
type PeerRepository interface {
	GetSelfPeer() *domain.Peer
	GetAllPeers() []*domain.Peer
}
type MessageStore interface {
	StateStore
	MessageRepository
	ControlRepository
	PeerRepository
}
type Resolver interface {
	ResolveTargetPeer(string) (*domain.Peer, string, error)
}
type Delivery interface {
	AttemptDirectSendObserved(*domain.MessagePayload, *diagnostics.Trace) error
	SendTypingDirect(string, []byte, *domain.MessagePayload) (*domain.MessagePayload, error)
}
type Dispatcher interface {
	DispatchMessage(string, string, string, string, time.Time, *diagnostics.Trace) (*domain.MessagePayload, error)
}
type Network interface {
	Resolver
	Delivery
	Dispatcher
	EnqueueMessage(*domain.MessagePayload, *diagnostics.Trace) bool
}
type PeerLearner interface {
	RegisterTCPPeer(string, string) string
	LearnTCP(string, domain.MessagePayload) string
}
type Service struct {
	Security        *security.Manager
	Groups          domain.GroupRepository
	AcceptMu        sync.Mutex
	Policy          BackoffPolicy
	Cfg             config.Config
	Store           MessageStore
	Publisher       Publisher
	Diagnostics     *diagnostics.Log
	Network         Network
	Learning        PeerLearner
	Dedup           *Deduplicator
	TypingCoalescer *TypingCoalescer
	Outbox          *OutboxService
}

func New(cfg config.Config, store MessageStore, publisher Publisher, log *diagnostics.Log, network Network, policies ...BackoffPolicy) *Service {
	var policy BackoffPolicy = FixedBackoff{}
	if len(policies) > 0 {
		policy = policies[0]
	}
	groups, _ := store.(domain.GroupRepository)
	return &Service{Groups: groups, Policy: policy, Cfg: cfg, Store: store, Publisher: publisher, Diagnostics: log, Network: network}
}
