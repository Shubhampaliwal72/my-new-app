package transport

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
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
	inboundMu      sync.Mutex
	inboundFiles   map[string]*activeInboundFile
}

type resumableReceiveStore interface {
	Transfer(string) (domain.TransferRecord, bool)
	CreateTransfer(domain.TransferRecord) error
	ResumeTransfer(string) error
	OpenTransferReceive(string) (domain.TransferCheckpoint, error)
	MarkTransferPublishing(string) error
	SetTransferState(string, string, string) error
	ApplyTransferControl(string, string, domain.TransferControl) (string, error)
	CommitIncomingTransfer(string, *domain.MessagePayload, string) error
}

type resumableTransferStore interface {
	ResumableTransferViews(string) []domain.TransferView
}

type wholeFileResendStore interface {
	SelectTransferFromBeginning(string, string) error
}

type resumableSettingsStore interface {
	TransferBudget() int64
	SetTransferBudget(int64) error
	DiscardTransferPartial(string, string) error
}

func New(cfg config.Config, store PeerStore, log *diagnostics.Log) *Service {
	files, _ := store.(domain.AttachmentRepository)
	return &Service{Cfg: cfg, Store: store, Diagnostics: log, StopChan: make(chan struct{}), Files: files, inboundFiles: make(map[string]*activeInboundFile)}
}

func (t *Service) ResumableTransferViews(conversation string) []domain.TransferView {
	store, ok := t.Store.(resumableTransferStore)
	if !ok {
		return []domain.TransferView{}
	}
	return store.ResumableTransferViews(conversation)
}

func (t *Service) SendTransferFromBeginning(id, conversation string) error {
	store, ok := t.Store.(wholeFileResendStore)
	if !ok {
		return fmt.Errorf("whole-file compatibility transfer unavailable")
	}
	transfers, ok := t.Store.(interface {
		Transfer(string) (domain.TransferRecord, bool)
	})
	if !ok {
		return fmt.Errorf("transfer history unavailable")
	}
	record, found := transfers.Transfer(id)
	if !found || record.Peer != conversation || t.savedTransferMessage(record) == nil {
		return fmt.Errorf("transfer message unavailable for retry")
	}
	if err := store.SelectTransferFromBeginning(id, conversation); err != nil {
		return err
	}
	record, found = transfers.Transfer(id)
	if !found || !t.enqueueSavedTransfer(record) {
		return fmt.Errorf("whole-file mode was saved, but the send queue is full; retry when the current send finishes")
	}
	return nil
}

func (t *Service) TransferBudget() int64 {
	store, ok := t.Store.(resumableSettingsStore)
	if !ok {
		return domain.TransferDefaultBudget
	}
	return store.TransferBudget()
}

func (t *Service) SetTransferBudget(bytes int64) error {
	store, ok := t.Store.(resumableSettingsStore)
	if !ok {
		return fmt.Errorf("resumable file storage unavailable")
	}
	return store.SetTransferBudget(bytes)
}

func (t *Service) DiscardTransfer(id, conversation string) error {
	store, ok := t.Store.(resumableSettingsStore)
	if !ok {
		return fmt.Errorf("resumable file storage unavailable")
	}
	return store.DiscardTransferPartial(id, conversation)
}

type activeInboundFile struct {
	transfer  domain.InboundFileTransfer
	conn      net.Conn
	mu        sync.Mutex
	received  int64
	cancelled bool
}

func (t *Service) registerInboundFile(conn net.Conn, msg domain.MessagePayload, conversation string) (*activeInboundFile, error) {
	var random [16]byte
	if _, err := rand.Read(random[:]); err != nil {
		return nil, err
	}
	active := &activeInboundFile{conn: conn, transfer: domain.InboundFileTransfer{
		ID: hex.EncodeToString(random[:]), MessageID: msg.ID, ConversationID: conversation,
		SenderName: msg.DisplayName, FileName: msg.FileAttachment.Name, TotalBytes: msg.FileAttachment.Size,
	}}
	t.inboundMu.Lock()
	if t.inboundFiles == nil {
		t.inboundFiles = make(map[string]*activeInboundFile)
	}
	t.inboundFiles[active.transfer.ID] = active
	t.inboundMu.Unlock()
	return active, nil
}

func (t *Service) InboundFileTransfers(conversation string) []domain.InboundFileTransfer {
	t.inboundMu.Lock()
	defer t.inboundMu.Unlock()
	rows := make([]domain.InboundFileTransfer, 0, len(t.inboundFiles))
	for _, active := range t.inboundFiles {
		if active.transfer.ConversationID != conversation {
			continue
		}
		row := active.transfer
		active.mu.Lock()
		row.ReceivedBytes = active.received
		active.mu.Unlock()
		rows = append(rows, row)
	}
	return rows
}

func (t *Service) CancelInboundFileTransfer(id, conversation string) bool {
	t.inboundMu.Lock()
	defer t.inboundMu.Unlock()
	active := t.inboundFiles[id]
	if active == nil || active.transfer.ConversationID != conversation {
		return false
	}
	active.mu.Lock()
	// Once every announced byte arrived, storage verification/finalization is
	// underway; closing the socket cannot safely promise that the file was stopped.
	if active.cancelled || active.received >= active.transfer.TotalBytes {
		active.mu.Unlock()
		return false
	}
	active.cancelled = true
	active.mu.Unlock()
	_ = active.conn.Close()
	return true
}

func (t *Service) unregisterInboundFile(active *activeInboundFile) {
	t.inboundMu.Lock()
	delete(t.inboundFiles, active.transfer.ID)
	t.inboundMu.Unlock()
}

type inboundProgressReader struct {
	reader interface{ Read([]byte) (int, error) }
	active *activeInboundFile
}

func (r inboundProgressReader) Read(p []byte) (int, error) {
	r.active.mu.Lock()
	cancelled := r.active.cancelled
	r.active.mu.Unlock()
	if cancelled {
		return 0, net.ErrClosed
	}
	n, err := r.reader.Read(p)
	if n > 0 {
		r.active.mu.Lock()
		if r.active.cancelled {
			r.active.mu.Unlock()
			return 0, net.ErrClosed
		}
		r.active.received += int64(n)
		r.active.mu.Unlock()
	}
	return n, err
}
