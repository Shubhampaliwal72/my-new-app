package storage

import (
	"fmt"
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
	d := w.Store.snapshotHeader()
	w.Store.Mu.Lock()
	if err := w.Store.ensureInstancesLocked(); err != nil {
		w.Store.Mu.Unlock()
		return err
	}
	w.Store.snapshotBody(d)
	w.Store.Mu.Unlock()
	if err := validateDeleteState(d); err != nil {
		return err
	}
	if err := validateReactionState(d); err != nil {
		return err
	}
	if err := w.Store.writeSnapshotTo(d, w.DataFile); err != nil {
		return err
	}
	for _, list := range d.Messages {
		for _, message := range list {
			if message != nil && w.Store.Diagnostics != nil {
				w.Store.Diagnostics.DiskFlushed(message)
			}
		}
	}
	return nil
}
