package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/security"
	"net"
	"sync"
	"time"
)

type PeerStore interface {
	View() *domain.State
	GetSelfPeer() *domain.Peer
}
type Sender interface {
	SendDirect(string, string, string, string, time.Time, *diagnostics.Trace) (*domain.MessagePayload, error)
	DeliverMessage(*domain.MessagePayload, *diagnostics.Trace) (bool, time.Duration)
}
type Receiver interface {
	MarkSeen(string) bool
	ReceiveMessage(domain.MessagePayload, string, *domain.Peer, *diagnostics.Trace)
	StoreIncoming(domain.MessagePayload, string, *domain.Peer, *diagnostics.Trace) (domain.MessagePayload, bool)
	PublishIncoming(domain.MessagePayload)
}
type PeerLearner interface {
	RegisterTCPPeer(string, string) string
	LearnTCP(string, domain.MessagePayload) string
}
type ControlHandler interface {
	MarkRead(string)
	ClearMessages(string)
	PublishTyping(string, domain.MessagePayload, string, string)
}
type Stopper interface{ Stop() }

type Service struct {
	Security       *security.Manager
	Files          domain.AttachmentRepository
	TypingBusy     sync.Map
	Cfg            config.Config
	Store          PeerStore
	Diagnostics    *diagnostics.Log
	Listener       net.Listener
	StopChan       chan struct{}
	Pool           *Pool
	PeerDispatcher *Dispatcher
	Sender         Sender
	Receiver       Receiver
	Learner        PeerLearner
	Controls       ControlHandler
	Outbox         Stopper
}

func New(cfg config.Config, store PeerStore, log *diagnostics.Log) *Service {
	files, _ := store.(domain.AttachmentRepository)
	return &Service{Cfg: cfg, Store: store, Diagnostics: log, StopChan: make(chan struct{}), Files: files}
}
