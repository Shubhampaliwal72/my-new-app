package storage

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

type Publisher interface{ BroadcastTopic(string, interface{}) }
type Observer interface {
	Lookup(interface{}) domain.Trace
	DiskFlushed(*domain.MessagePayload)
}
type PoolLifecycle interface {
	Remove(string)
	ResetAll()
	Prewarm(string, string)
}
type RetryTrigger interface{ Trigger() }
type Prewarmer interface{ Prewarm(string) }
type Options struct {
	FileSpace       func(string) (string, uint64, error)
	FileIOFault     func(string) error
	HistoryIOFault  func(string) error
	SelfCheck       func(domain.Profile, string, int, map[string]struct{}) bool
	Publisher       Publisher
	Observer        Observer
	LocalIPv4       func() map[string]struct{}
	InitialTCPPort  int
	Debounce        time.Duration
	ContentWindowMS int64
	HistoryPage     int
	HopCapacity     int
}
type Store struct {
	transferMu      sync.Mutex
	transferFaults  map[string]error
	Transfers       *domain.TransferState
	fileBudget      fileBudget
	attachmentMu    sync.Mutex
	Clear           *domain.ClearState
	SharedEdits     *domain.SharedEditState
	SharedDeletes   *domain.SharedDeleteState
	SharedReactions *domain.SharedReactionState
	SharedPins      *domain.SharedPinState
	// Serialize loading against flushes. A failed reload blocks all subsequent
	// writes until an explicit successful reload, even during writer shutdown.
	historyMu       sync.Mutex
	historyError    error
	LocalActionsMu  sync.RWMutex
	LocalEdits      map[string]map[string]domain.LocalMessageEdit
	DeletedMessages map[string]map[string]int64
	ScheduleMu      sync.RWMutex
	Scheduled       map[string]domain.ScheduledMessage
	MediaMu         sync.Mutex
	SearchMu        sync.Mutex
	SearchHash      uint64
	SearchIndex     map[string][]int
	SearchDocuments []domain.SearchResult
	domain.State
	Diagnostics       Observer
	DataFile          string
	WSHub             Publisher
	Pool              PoolLifecycle
	Prewarmer         Prewarmer
	Outbox            RetryTrigger
	PersistenceWriter *DBPersistenceWriter
	HopMu             sync.RWMutex
	RecentHops        []domain.HopTimings
	Options           Options
}

func (s *Store) View() *domain.State { return &s.State }
