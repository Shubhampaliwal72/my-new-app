package storage

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"os"
	"time"
)

// DBPersistenceWriter writes database state atomically in the background with debouncing
type DBPersistenceWriter struct {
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

// KNOWN-DEFECT: production shutdown neither stops nor joins this writer (fix in Step 3)
func (w *DBPersistenceWriter) Loop() {
	defer close(w.DoneCh)
	var timer *time.Timer
	var timerCh <-chan time.Time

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

// KNOWN-DEFECT: the snapshot copies message pointers, not message values (fix in Step 3).
func (w *DBPersistenceWriter) FlushAtomic() {
	w.Store.Mu.RLock()
	profileCopy := w.Store.Profile
	peersCopy := make(map[string]*domain.Peer, len(w.Store.Peers))
	for k, v := range w.Store.Peers {
		if v != nil {
			p := *v
			peersCopy[k] = &p
		}
	}
	messagesCopy := make(map[string][]*domain.MessagePayload, len(w.Store.Messages))
	for k, list := range w.Store.Messages {
		listCopy := make([]*domain.MessagePayload, len(list))
		copy(listCopy, list)
		messagesCopy[k] = listCopy
	}
	w.Store.Mu.RUnlock()

	dump := struct {
		Profile  domain.Profile                      `json:"profile"`
		Peers    map[string]*domain.Peer             `json:"peers"`
		Messages map[string][]*domain.MessagePayload `json:"messages"`
	}{
		Profile:  profileCopy,
		Peers:    peersCopy,
		Messages: messagesCopy,
	}

	data, err := json.MarshalIndent(dump, "", "  ")
	if err != nil {
		return
	}

	tmpFile := fmt.Sprintf("%s.tmp.%d", w.DataFile, time.Now().UnixNano())
	if err := os.WriteFile(tmpFile, data, 0644); err != nil {
		return
	}
	if err := os.Rename(tmpFile, w.DataFile); err != nil {
		log.Printf("[Persistence] rename failed: %v", err)
		return
	}
	for _, list := range messagesCopy {
		for _, message := range list {
			if message != nil {
				w.Store.Diagnostics.DiskFlushed(message)
			}
		}
	}
}
