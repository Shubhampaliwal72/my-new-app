package main

import (
	"context"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
	"github.com/yourname/messenger-backend/internal/httpapi"
	"github.com/yourname/messenger-backend/internal/messaging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/security"
	"github.com/yourname/messenger-backend/internal/storage"
	"github.com/yourname/messenger-backend/internal/transport"
	"github.com/yourname/messenger-backend/internal/wshub"
	"net/http"
)

type engine struct {
	context       context.Context
	stopEdits     func()
	stopDeletes   func()
	stopClear     func()
	stopReactions func()
	stopPins      func()
	security      *security.Manager
	scheduleDone  <-chan struct{}
	cfg           config.Config
	store         *storage.Store
	hub           *wshub.Hub
	discovery     *discovery.Manager
	network       *transport.Service
	messages      *messaging.Service
	log           *diagnostics.Log
	bus           *events.Bus
}

func wire(ctx context.Context, cfg config.Config) (*engine, error) {
	d := diagnostics.New(diagnostics.Limits{Traces: config.TraceCapacity, Phases: config.TracePhaseCapacity, Errors: config.TraceErrorCapacity, Observations: config.ObservationCapacity, BodyBytes: config.ObservationBodyLimit, EventIDBytes: config.ObservationEventIDBytes, DetailBytes: config.ObservationDetailBytes})
	bus := events.New()
	bus.SetObserver(d)
	store, err := storage.New(cfg.DataDir, storage.Options{Publisher: bus, Observer: storageObserver{d}, LocalIPv4: netinfo.CollectLocalIPv4, SelfCheck: netinfo.IsSelfPeer, InitialTCPPort: config.DefaultTCPPort, Debounce: config.PersistenceDebounce, ContentWindowMS: config.ContentDuplicateWindowMS, HistoryPage: config.DefaultHistoryPage, HopCapacity: config.HopCapacity})
	if err != nil {
		return nil, err
	}
	hub := wshub.New(ctx, bus)
	hub.Diagnostics = d
	u := discovery.New(ctx, cfg, store, d, bus, transport.Prober{})
	u.Prewarmer = dynamicPrewarmer{store}
	u.Strategies = discovery.Strategies{Broadcast: &discovery.BroadcastStrategy{Manager: u}, Sweep: &discovery.SweepStrategy{Manager: u}, Manual: &discovery.ManualStrategy{Manager: u}, Learn: &discovery.LearnFromTCP{Cfg: cfg, Store: store}}
	return &engine{context: ctx, cfg: cfg, store: store, hub: hub, discovery: u, log: d, bus: bus}, nil
}
func (e *engine) wireMessaging() {
	network := transport.New(e.cfg, e.store, e.log)
	network.Security = e.security
	if e.security != nil {
		e.security.FileHandler = network.HandleResumableFile
	}
	network.Pool = transport.NewPeerConnectionPool(network)
	network.PeerDispatcher = transport.NewDispatcher(network)
	service := messaging.New(e.cfg, e.store, e.bus, e.log, network)
	service.Security = e.security
	service.Dedup = messaging.NewDeduplicator(config.DedupCapacity)
	service.Learning = e.discovery
	network.Sender = service
	network.Receiver = service
	network.Controls = service
	network.Learner = e.discovery
	service.TypingCoalescer = messaging.NewTypingCoalescer(service)
	e.store.Pool = network.Pool
	e.store.Prewarmer = network
	service.Outbox = messaging.NewOutboxService(e.store, network, e.bus, messaging.FixedBackoff{})
	network.Outbox = service.Outbox
	e.store.Outbox = service.Outbox
	e.network = network
	e.messages = service
	if e.security != nil {
		e.security.EditHandler = service.ReceiveSharedEdit
		e.security.DeleteHandler = service.ReceiveSharedDelete
		e.security.ReactionHandler = service.ReceiveSharedReaction
		e.security.PinHandler = service.ReceiveSharedPin
	}
}
func (e *engine) handler(ctx context.Context) http.Handler {
	collector := &diagnostics.Collector{Ports: diagnostics.Ports{HTTPPort: e.cfg.HTTPPort, TCPPort: e.cfg.TCPPort, DiscoveryPort: e.cfg.DiscoveryPort}, Store: e.store, Discovery: e.discovery, Pool: e.network.Pool, Transport: e.network, Hub: e.hub, Log: e.log, Adapters: netinfo.GetAllAdapters}
	service := &app.Service{Context: ctx, Config: e.cfg, Store: e.store, Discovery: e.discovery, Sender: e.messages, Typing: e.messages.TypingCoalescer, Connections: e.network, Pool: e.network.Pool, Publisher: e.bus, Netinfo: netinfo.System{}, Prober: transport.Prober{}, Collector: collector, Log: e.log, WebSocket: e.hub, InboundFiles: e.network, ResumableFiles: e.network, UserBackups: e.store, AttachmentPolicy: e.store}
	if e.security != nil {
		service.Security = e.security
	}
	if e.stopEdits == nil {
		e.stopEdits = e.messages.RunSharedEdits(ctx)
	}
	if e.stopDeletes == nil {
		e.stopDeletes = e.messages.RunSharedDeletes(ctx)
	}
	if e.stopReactions == nil {
		e.stopReactions = e.messages.RunSharedReactions(ctx)
	}
	if e.stopPins == nil {
		e.stopPins = e.messages.RunSharedPins(ctx)
	}
	e.stopClear = func() { service.StopClear(); e.stopEdits(); e.stopDeletes(); e.stopReactions(); e.stopPins() }
	service.Prober = transport.Prober{Security: e.security}
	e.scheduleDone = service.RunSchedules(ctx)
	return httpapi.New(service, e.cfg.LocalToken)
}

type dynamicPrewarmer struct{ store *storage.Store }

func (p dynamicPrewarmer) Prewarm(peer string) {
	if p.store.Prewarmer != nil {
		p.store.Prewarmer.Prewarm(peer)
	}
}

type storageObserver struct{ log *diagnostics.Log }

func (o storageObserver) Lookup(payload interface{}) domain.Trace { return o.log.TraceFor(payload) }
func (o storageObserver) DiskFlushed(message *domain.MessagePayload) {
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
