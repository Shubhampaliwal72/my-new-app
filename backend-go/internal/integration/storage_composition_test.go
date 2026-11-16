package integration

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/storage"
)

type storageDiagnosticAdapter struct{ log *DiagnosticLog }

func (o storageDiagnosticAdapter) Lookup(payload interface{}) domain.Trace {
	return o.log.TraceFor(payload)
}
func (o storageDiagnosticAdapter) DiskFlushed(message *domain.MessagePayload) {
	t := o.log.TraceFor(message)
	if t == nil {
		return
	}
	t.Mu.Lock()
	recorded := t.DiskRecorded
	t.DiskRecorded = true
	t.Mu.Unlock()
	if !recorded {
		t.Mark("disk_flushed", "atomic rename completed")
	}
}
func diagnosticForStore(store *Store) *DiagnosticLog {
	return store.Diagnostics.(storageDiagnosticAdapter).log
}
func newStore(directory string, hub *WSHub) *Store {
	d := newDiagnosticLog()
	hub.Diagnostics = d
	hub.Bus.SetObserver(d)
	store, err := storage.New(directory, storage.Options{Publisher: hub.Bus, Observer: storageDiagnosticAdapter{d}, LocalIPv4: collectLocalIPv4, SelfCheck: netinfo.IsSelfPeer, InitialTCPPort: config.DefaultTCPPort, Debounce: config.PersistenceDebounce, ContentWindowMS: config.ContentDuplicateWindowMS, HistoryPage: config.DefaultHistoryPage, HopCapacity: config.HopCapacity})
	if err != nil {
		panic(err) // Test fixture construction must never fall back to empty history.
	}
	return store
}
