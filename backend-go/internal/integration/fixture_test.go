package integration

import (
	"bufio"
	"context"
	"fmt"
	appconfig "github.com/yourname/messenger-backend"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
	"github.com/yourname/messenger-backend/internal/httpapi"
	"github.com/yourname/messenger-backend/internal/messaging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"github.com/yourname/messenger-backend/internal/storage"
	"github.com/yourname/messenger-backend/internal/transport"
	"github.com/yourname/messenger-backend/internal/wshub"
	"io"
	"net"
	"net/http"
	"time"
)

type Config = config.Config

type Peer = domain.Peer

type MessagePayload = domain.MessagePayload

type PresencePacket = protocol.PresencePacket

type SendMessageRequest = domain.SendMessageRequest

type Profile = domain.Profile

type HopTimings = domain.HopTimings

func collectLocalIPv4() map[string]struct{} { return netinfo.CollectLocalIPv4() }

func resolveLocalIPv4() string { return netinfo.ResolveLocalIPv4() }

func getAllAdapters() []map[string]interface{} { return netinfo.GetAllAdapters() }

type ConnectionPoolStats = domain.ConnectionPoolStats

func tcpRemoteIPv4(conn net.Conn) string { return netinfo.RemoteIPv4(conn) }

type Store = storage.Store
type DBPersistenceWriter = storage.DBPersistenceWriter

type WSClient = wshub.Client
type WSHub = wshub.Hub
type wsDiagnosticFrame = wshub.Frame

func newWSHub() *WSHub                               { return wshub.New(context.Background(), events.New()) }
func writeWSFrame(w io.Writer, payload []byte) error { return wshub.WriteFrame(w, payload) }
func readWSFrame(r *bufio.Reader) ([]byte, error)    { return wshub.ReadFrame(r) }

type PooledConn = transport.PooledConn
type PeerConnectionPool = transport.Pool
type PeerDispatcher = transport.Dispatcher
type OutboundTask = transport.OutboundTask
type SendMessageResult = transport.SendMessageResult

func tcpPingPeer(ip string, port int, timeout time.Duration, self *Peer, instanceID string) (bool, string) {
	return transport.ProbeTCP(ip, port, timeout, self, instanceID)
}

type UDPDiscovery = discovery.Manager

type dynamicPrewarmer struct{ store *Store }

func (p dynamicPrewarmer) Prewarm(peer string) {
	if p.store.Prewarmer != nil {
		p.store.Prewarmer.Prewarm(peer)
	}
}
func newUDPDiscovery(cfg Config, store *Store) *UDPDiscovery {
	u := discovery.New(context.Background(), cfg, store, diagnosticForStore(store), store.WSHub, discovery.ProbeFunc(tcpPingPeer))
	u.Prewarmer = dynamicPrewarmer{store}
	u.Strategies = discovery.Strategies{Broadcast: &discovery.BroadcastStrategy{Manager: u}, Sweep: &discovery.SweepStrategy{Manager: u}, Manual: &discovery.ManualStrategy{Manager: u}, Learn: &discovery.LearnFromTCP{Cfg: cfg, Store: store}}
	return u
}

type Deduplicator = messaging.Deduplicator
type TypingCoalescer = messaging.TypingCoalescer
type OutboxService = messaging.OutboxService

func newDeduplicator(size int) *Deduplicator { return messaging.NewDeduplicator(size) }

type TCPMessaging struct {
	*messaging.Service
	Transport *transport.Service
	Pool      *transport.Pool
	Listener  net.Listener
}

func (t *TCPMessaging) Start() error {
	err := t.Transport.Start()
	t.Listener = t.Transport.Listener
	return err
}
func (t *TCPMessaging) Stop()                 { t.Transport.Stop() }
func (t *TCPMessaging) Prewarm(target string) { t.Transport.Prewarm(target) }
func (t *TCPMessaging) AttemptDirectSend(m *MessagePayload) error {
	return t.Transport.AttemptDirectSend(m)
}
func (t *TCPMessaging) SendReadReceipt(peer, id string) { t.Transport.SendReadReceipt(peer, id) }
func newTCPMessaging(cfg Config, store *Store) *TCPMessaging {
	network := transport.New(cfg, store, diagnosticForStore(store))
	service := messaging.New(cfg, store, store.WSHub, diagnosticForStore(store), network)
	tm := &TCPMessaging{Service: service, Transport: network}
	network.Pool = transport.NewPeerConnectionPool(network)
	tm.Pool = network.Pool
	network.PeerDispatcher = transport.NewDispatcher(network)
	service.Dedup = messaging.NewDeduplicator(config.DedupCapacity)
	service.Learning = &discovery.LearnFromTCP{Cfg: cfg, Store: store}
	network.Sender = service
	network.Receiver = service
	network.Controls = service
	network.Learner = service.Learning
	service.TypingCoalescer = messaging.NewTypingCoalescer(service)
	store.Pool = network.Pool
	store.Prewarmer = network
	service.Outbox = messaging.NewOutboxService(store, network, store.WSHub, messaging.FixedBackoff{})
	network.Outbox = service.Outbox
	store.Outbox = service.Outbox
	return tm
}

func applicationName() string                       { return appconfig.Name() }
func corsMiddleware(next http.Handler) http.Handler { return httpapi.CORS(next) }
func newHTTPHandler(cfg Config, store *Store, udp *UDPDiscovery, tcp *TCPMessaging, hub *WSHub) http.Handler {
	cfg.AppName = applicationName()
	cfg.ObservationBytes = config.ObservationBodyLimit
	return httpapi.CORS(httpapi.Routes(&app.Service{Context: context.Background(), Config: cfg, Store: store, Discovery: udp, Sender: tcp.Service, Typing: tcp.TypingCoalescer, Connections: tcp.Transport, Pool: tcp.Pool, Publisher: hub, Netinfo: netinfo.System{}, Prober: transport.Prober{}, Collector: newCollector(cfg, store, udp, tcp, hub), Log: diagnosticForStore(store), WebSocket: hub}))
}
func observeDiagnostic(d *DiagnosticLog, w http.ResponseWriter, r *http.Request) {
	httpapi.CORS(httpapi.Routes(&app.Service{Config: config.New(applicationName()), Log: d})).ServeHTTP(w, r)
}

func (t *TCPMessaging) SendMessage(id, target, body, kind string) (*MessagePayload, error) {
	m, err := t.Service.SendMessage(id, target, body, kind)
	if err != nil || kind == "TYPING" {
		return m, err
	}
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) {
		for _, stored := range t.Store.GetMessages(m.TargetPeerID) {
			if stored.ID == m.ID && !domain.IsPending(stored.Status) {
				return stored, nil
			}
		}
		time.Sleep(time.Millisecond)
	}
	return m, fmt.Errorf("test delivery waiter timed out for %s", id)
}
