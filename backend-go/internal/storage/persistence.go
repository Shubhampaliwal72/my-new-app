package storage

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"os"
	"sync"
	"time"
)

// DBPersistenceWriter writes database state atomically in the background with debouncing
type DBPersistenceWriter struct {
	FlushMu  sync.Mutex    `json:"-"`
	DoneCh   chan struct{} `json:"-"`
	DataFile string        `json:"-"`
	Store    *Store        `json:"-"`
	NotifyCh chan struct{} `json:"-"`
	StopCh   chan struct{} `json:"-"`
}

func newDBPersistenceWriter(dataFile string, store *Store) *DBPersistenceWriter {
	w := &DBPersistenceWriter{
		DoneCh:   make(chan struct{}),
		DataFile: dataFile,
		Store:    store,
		NotifyCh: make(chan struct{}, 1),
		StopCh:   make(chan struct{}),
	}
	go w.Loop()
	return w
}

func (w *DBPersistenceWriter) Notify() {
	select {
	case w.NotifyCh <- struct{}{}:
	default:
	}
}

// Production shutdown stops and joins the writer, including its final flush.
func (w *DBPersistenceWriter) Loop() {
	defer close(w.DoneCh)
	var timer *time.Timer
	var timerCh <-chan time.Time
	defer func() {
		if timer != nil {
			timer.Stop()
		}
	}()

	for {
		select {
		case <-w.StopCh:
			w.FlushAtomic()
			return
		case <-w.NotifyCh:
			// Requirement 2a: Debounced to at most once per second
			if timer == nil {
				timer = time.NewTimer(w.Store.Options.Debounce)
				timerCh = timer.C
			}
		case <-timerCh:
			timer = nil
			timerCh = nil
			w.FlushAtomic()
		}
	}
}

// Snapshot values while locked; marshaling and disk I/O happen after unlock.
func (w *DBPersistenceWriter) FlushAtomic() error {
	w.FlushMu.Lock()
	defer w.FlushMu.Unlock()
	return w.flushAtomicLocked()
}
func (w *DBPersistenceWriter) flushAtomicLocked() error {
	w.Store.historyMu.Lock()
	defer w.Store.historyMu.Unlock()
	if w.Store.historyError != nil {
		return fmt.Errorf("history persistence blocked after failed load: %w", w.Store.historyError)
	}
	w.Store.ProfileMu.RLock()
	profileCopy := w.Store.Profile
	w.Store.ProfileMu.RUnlock()
	peersCopy := w.Store.PeerRegistry.Snapshot()
	scheduledCopy := w.Store.ListScheduled()
	groupsCopy := w.Store.ListGroupRecords()
	w.Store.Mu.RLock()
	localEditsCopy := make(map[string]map[string]domain.LocalMessageEdit, len(w.Store.LocalEdits))
	for key, edits := range w.Store.LocalEdits {
		localEditsCopy[key] = make(map[string]domain.LocalMessageEdit, len(edits))
		for id, edit := range edits {
			localEditsCopy[key][id] = edit
		}
	}
	deletedCopy := make(map[string]map[string]int64, len(w.Store.DeletedMessages))
	for key, ids := range w.Store.DeletedMessages {
		deletedCopy[key] = make(map[string]int64, len(ids))
		for id, at := range ids {
			deletedCopy[key][id] = at
		}
	}
	messagesCopy := make(map[string][]*domain.MessagePayload, len(w.Store.Messages))
	for k, list := range w.Store.Messages {
		listCopy := make([]*domain.MessagePayload, len(list))
		for i, message := range list {
			listCopy[i] = cloneMessage(message)
		}
		messagesCopy[k] = listCopy
	}
	w.Store.Mu.RUnlock()

	dump := struct {
		LocalEdits      map[string]map[string]domain.LocalMessageEdit `json:"localEdits,omitempty"`
		DeletedMessages map[string]map[string]int64                   `json:"deletedMessages,omitempty"`
		SchemaVersion   int                                           `json:"schemaVersion"`
		Scheduled       []domain.ScheduledMessage                     `json:"scheduled,omitempty"`
		Profile         domain.Profile                                `json:"profile"`
		Peers           map[string]*domain.Peer                       `json:"peers"`
		Messages        map[string][]*domain.MessagePayload           `json:"messages"`
		Groups          []domain.GroupRecord                          `json:"groups,omitempty"`
	}{
		LocalEdits: localEditsCopy, DeletedMessages: deletedCopy, SchemaVersion: historySchemaVersion, Scheduled: scheduledCopy,
		Profile:  profileCopy,
		Peers:    peersCopy,
		Messages: messagesCopy,
		Groups:   groupsCopy,
	}

	data, err := json.MarshalIndent(dump, "", "  ")
	if err != nil {
		return err
	}

	tmpFile := fmt.Sprintf("%s.tmp.%d", w.DataFile, time.Now().UnixNano())
	defer os.Remove(tmpFile)
	file, err := os.OpenFile(tmpFile, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if err != nil {
		return err
	}
	if _, err = file.Write(data); err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	if err := os.Rename(tmpFile, w.DataFile); err != nil {
		log.Printf("[Persistence] rename failed: %v", err)
		_ = os.Remove(tmpFile)
		return err
	}
	for _, list := range messagesCopy {
		for _, message := range list {
			if message != nil {
				if w.Store.Diagnostics != nil {
					w.Store.Diagnostics.DiskFlushed(message)
				}
			}
		}
	}
	return nil
}
