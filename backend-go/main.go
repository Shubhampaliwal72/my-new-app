package main

import (
	"bufio"
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
	"github.com/yourname/messenger-backend/internal/messaging"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"github.com/yourname/messenger-backend/internal/storage"
	"github.com/yourname/messenger-backend/internal/transport"
	"github.com/yourname/messenger-backend/internal/wshub"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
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

// -------------------------------------------------------------
// Network Interface Resolution
// -------------------------------------------------------------

func resolveLocalIPv4() string { return netinfo.ResolveLocalIPv4() }

func getAllAdapters() []map[string]interface{} { return netinfo.GetAllAdapters() }

// -------------------------------------------------------------
// UDP Discovery Service (Mutual 2-Way Handshake + Subnet Sweep)
// -------------------------------------------------------------

// -------------------------------------------------------------
// Message Deduplicator (Part 1.2c: Ring buffer of last 1,000 IDs)
// -------------------------------------------------------------

// -------------------------------------------------------------
// Pooled TCP Connections (Part 1: Stale Connection Prevention)
// -------------------------------------------------------------

type ConnectionPoolStats = domain.ConnectionPoolStats

// -------------------------------------------------------------
// TCP Messaging Service (P2P Sockets with strict timeouts)
// -------------------------------------------------------------

// -------------------------------------------------------------
// OutboxService: Background resilient sender for outgoing messages
// -------------------------------------------------------------

func tcpRemoteIPv4(conn net.Conn) string { return netinfo.RemoteIPv4(conn) }

// -------------------------------------------------------------
// WebSocket Hub with Non-Blocking Per-Client Buffers & STOMP Support
// -------------------------------------------------------------

// -------------------------------------------------------------
// HTTP REST Controller
// -------------------------------------------------------------

func corsMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "null" || origin == "" {
			w.Header().Set("Access-Control-Allow-Origin", "*")
		} else {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS, HEAD")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, Pragma, Cache-Control, X-Requested-With, Accept")
		w.Header().Set("Access-Control-Allow-Private-Network", "true")
		w.Header().Set("Connection", "keep-alive")
		w.Header().Set("Keep-Alive", "timeout=120, max=1000")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	log.Printf("[Go-Backend] Initializing %s Go Backend Engine...", applicationName())

	cfg := config.Load(applicationName())

	wsHub := newWSHub()
	store := newStore(cfg.DataDir, wsHub)
	store.Profile.TCPPort = cfg.TCPPort
	if d := os.Getenv("DISPLAY_NAME"); d != "" {
		store.Profile.DisplayName = d
	}
	if h := os.Getenv("DEVICE_NAME"); h != "" {
		store.Profile.Hostname = h
		if os.Getenv("DISPLAY_NAME") == "" {
			store.Profile.DisplayName = h
		}
	}

	// Resolve local IP address
	localIP := resolveLocalIPv4()
	store.UpdateActiveIP(localIP)
	log.Printf("[Go-Backend] Detected active network IP: %s (hostname: %s)", localIP, store.Profile.Hostname)

	// Start UDP Discovery Service
	udpService := newUDPDiscovery(cfg, store)
	// Discovery binding is composed separately.
	if err := udpService.Start(); err != nil {
		log.Printf("[Go-Backend] WARNING: Failed to start UDP Discovery: %v. Running in degraded mode with TCP sweep and diagnostics.", err)
	}

	// Periodic network interface change listener (re-announce immediately on network change)
	go func() {
		lastKnownIP := localIP
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for range ticker.C {
			currentIP := resolveLocalIPv4()
			if currentIP != "" && currentIP != "127.0.0.1" && currentIP != lastKnownIP {
				log.Printf("[Go-Backend] Network change detected: IP shifted from %s -> %s", lastKnownIP, currentIP)
				lastKnownIP = currentIP
				store.UpdateActiveIP(currentIP)
				udpService.BroadcastPresence("HELLO")
				go udpService.TriggerSubnetSweep()
			}
		}
	}()

	// Start TCP Messaging Service
	tcpService := newTCPMessaging(cfg, store)
	if err := tcpService.Start(); err != nil {
		log.Fatalf("[Go-Backend] Failed to start TCP Messaging: %v", err)
	}

	handler := newHTTPHandler(cfg, store, udpService, tcpService, wsHub)

	listener, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", cfg.HTTPPort))
	if err != nil {
		log.Fatalf("[Go-Backend] Failed to bind HTTP server port %d: %v. Another process is already occupying this port.", cfg.HTTPPort, err)
	}

	server := &http.Server{
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		IdleTimeout:       120 * time.Second,
	}
	server.SetKeepAlivesEnabled(true)

	go func() {
		log.Printf("[Go-Backend] HTTP REST API listening on 0.0.0.0:%d", cfg.HTTPPort)
		if err := server.Serve(listener); err != nil && err != http.ErrServerClosed {
			log.Fatalf("[Go-Backend] HTTP server error: %v", err)
		}
	}()

	// Graceful shutdown on SIGINT/SIGTERM
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, os.Interrupt, syscall.SIGTERM)
	<-sigChan

	log.Println("[Go-Backend] Shutting down gracefully...")
	udpService.Stop()
	tcpService.Stop()
	_ = server.Close()
	log.Println("[Go-Backend] Engine stopped cleanly.")
}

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
