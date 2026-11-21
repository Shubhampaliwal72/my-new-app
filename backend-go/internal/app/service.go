package app

import (
	"context"
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"sync"
	"time"
)

type StateStore interface{ View() *domain.State }
type PeerStore interface {
	GetSelfPeer() *domain.Peer
	GetAllPeers() []*domain.Peer
	GetOnlinePeers() []*domain.Peer
}
type HistoryStore interface {
	GetMessages(string) []*domain.MessagePayload
	MarkRead(string)
	ClearMessages(string)
}
type ProfileStore interface {
	SaveToDisk()
	UpdateActiveIP(string)
}
type Repository interface {
	StateStore
	PeerStore
	HistoryStore
	ProfileStore
}
type Presence interface {
	BroadcastPresence(string)
	SendDirectPresence(string, string)
	TriggerSubnetSweep()
}
type DiscoverySettings interface {
	SetAppearOffline(bool)
	IsAppearOffline() bool
	AddManualPeer(domain.ManualPeerRequest) *domain.Peer
}
type TypingDelivery interface {
	SendDirectTyping(string, bool, string, *diagnostics.Trace)
}
type Discovery interface {
	Presence
	DiscoverySettings
	TypingDelivery
}
type Sender interface {
	SendMessage(string, string, string, string) (*domain.MessagePayload, error)
	SendMessageObserved(string, string, string, string, string, ...time.Time) (*domain.MessagePayload, error)
}
type TypingSender interface {
	QueueTyping(string, bool, string, ...uint64)
}
type ConnectionControl interface {
	Prewarm(string)
	SendReadReceipt(string, string)
}
type PoolControl interface{ ResetAll() }
type Publisher interface{ BroadcastTopic(string, interface{}) }
type NetworkInfo interface {
	ResolveLocalIPv4() string
	GetAllAdapters() []map[string]interface{}
}
type Prober interface {
	ProbeTCP(string, int, time.Duration, *domain.Peer, string) (bool, string)
}
type Snapshot interface{ Collect() map[string]interface{} }
type Observer interface {
	Begin(string, string, string, string, string) *diagnostics.Trace
	Snapshot() []json.RawMessage
	ClientSnapshot() []domain.ClientObservation
	RecordObservation(domain.ClientObservation) bool
}
type WebSocket interface {
	HandleWebSocket(http.ResponseWriter, *http.Request)
}
type InboundFileTransfers interface {
	InboundFileTransfers(string) []domain.InboundFileTransfer
	CancelInboundFileTransfer(string, string) bool
}
type ResumableTransfers interface {
	ResumableTransferViews(string) []domain.TransferView
	ControlTransfer(string, string, string) error
	SendTransferFromBeginning(string, string) error
	TransferBudget() int64
	SetTransferBudget(int64) error
	DiscardTransfer(string, string) error
}
type UserBackups interface {
	ExportUserBackup(string) ([]byte, error)
	RestoreUserBackup([]byte, string) (domain.UserBackupRestoreResult, error)
}
type AttachmentInventoryStore interface {
	AttachmentInventory() (domain.AttachmentInventory, error)
}
type AttachmentPolicy interface {
	AttachmentLimits() (int64, int64)
	SetAttachmentLimits(int64, int64) error
}
type Service struct {
	clearMu          sync.Mutex
	clearRequestMu   sync.Mutex
	clearWorkers     sync.WaitGroup
	clearClosed      bool
	clearFlights     map[string]bool
	Security         http.Handler
	JobMu            sync.Mutex
	Context          context.Context
	Config           config.Config
	Store            Repository
	Discovery        Discovery
	Sender           Sender
	Typing           TypingSender
	Connections      ConnectionControl
	Pool             PoolControl
	Publisher        Publisher
	Netinfo          NetworkInfo
	Prober           Prober
	Collector        Snapshot
	Log              Observer
	WebSocket        WebSocket
	InboundFiles     InboundFileTransfers
	ResumableFiles   ResumableTransfers
	UserBackups      UserBackups
	AttachmentPolicy AttachmentPolicy
}
