package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/discovery"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/events"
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
	"strings"
	"sync"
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

type Deduplicator struct {
	Mu      sync.Mutex       `json:"-"`
	SeenIDs map[string]int64 `json:"-"`
	Ring    []string         `json:"-"`
	Head    int              `json:"-"`
	MaxSize int              `json:"-"`
}

func newDeduplicator(maxSize int) *Deduplicator {
	if maxSize <= 0 {
		maxSize = 1000
	}
	return &Deduplicator{
		SeenIDs: make(map[string]int64, maxSize),
		Ring:    make([]string, maxSize),
		MaxSize: maxSize,
	}
}

func (d *Deduplicator) MarkSeen(id string) bool {
	if id == "" {
		return false
	}
	d.Mu.Lock()
	defer d.Mu.Unlock()
	if _, exists := d.SeenIDs[id]; exists {
		return true // duplicate
	}
	oldID := d.Ring[d.Head]
	if oldID != "" {
		delete(d.SeenIDs, oldID)
	}
	d.Ring[d.Head] = id
	d.SeenIDs[id] = time.Now().UnixMilli()
	d.Head = (d.Head + 1) % d.MaxSize
	return false
}

// -------------------------------------------------------------
// Pooled TCP Connections (Part 1: Stale Connection Prevention)
// -------------------------------------------------------------

type ConnectionPoolStats = domain.ConnectionPoolStats

// -------------------------------------------------------------
// TCP Messaging Service (P2P Sockets with strict timeouts)
// -------------------------------------------------------------

type TypingCoalescer struct {
	Tm        *TCPMessaging               `json:"-"`
	Mu        sync.Mutex                  `json:"-"`
	PeerState map[string]*peerTypingState `json:"-"`
}

type peerTypingState struct {
	Mu           sync.Mutex  `json:"-"`
	TargetPeerID string      `json:"-"`
	IsTyping     bool        `json:"-"`
	LastSentMs   int64       `json:"-"`
	Timer        *time.Timer `json:"-"`
}

func newTypingCoalescer(tm *TCPMessaging) *TypingCoalescer {
	return &TypingCoalescer{
		Tm:        tm,
		PeerState: make(map[string]*peerTypingState),
	}
}

// 11. Send "typing" on FIRST keystroke immediately, then refresh every ~3s while typing continues
func (tc *TypingCoalescer) QueueTyping(targetPeerID string, isTyping bool, diagnosticID string) {
	tc.Mu.Lock()
	state, exists := tc.PeerState[targetPeerID]
	if !exists {
		state = &peerTypingState{
			TargetPeerID: targetPeerID,
		}
		tc.PeerState[targetPeerID] = state
	}
	tc.Mu.Unlock()

	state.Mu.Lock()
	defer state.Mu.Unlock()

	now := time.Now().UnixMilli()
	state.IsTyping = isTyping

	if !isTyping {
		// Stopped typing: send immediately
		if state.Timer != nil {
			state.Timer.Stop()
			state.Timer = nil
		}
		state.LastSentMs = now
		go func(pID string) {
			_, _ = tc.Tm.SendMessageObserved("", pID, "false", "TYPING", diagnosticID)
		}(targetPeerID)
		return
	}

	// First keystroke: send immediately! Refresh every 3 seconds while typing continues.
	if now-state.LastSentMs >= 3000 || state.LastSentMs == 0 {
		state.LastSentMs = now
		go func(pID string) {
			_, _ = tc.Tm.SendMessageObserved("", pID, "true", "TYPING", diagnosticID)
		}(targetPeerID)
	}
}

// -------------------------------------------------------------
// OutboxService: Background resilient sender for outgoing messages
// -------------------------------------------------------------

type OutboxService struct {
	Store      *Store        `json:"-"`
	TcpService *TCPMessaging `json:"-"`
	NotifyCh   chan struct{} `json:"-"`
	StopCh     chan struct{} `json:"-"`
	Mu         sync.Mutex    `json:"-"`
}

func newOutboxService(store *Store, tcpService *TCPMessaging) *OutboxService {
	obs := &OutboxService{
		Store:      store,
		TcpService: tcpService,
		NotifyCh:   make(chan struct{}, 1),
		StopCh:     make(chan struct{}),
	}
	go obs.Loop()
	return obs
}

func (obs *OutboxService) Trigger() {
	select {
	case obs.NotifyCh <- struct{}{}:
	default:
	}
}

func (obs *OutboxService) Stop() {
	select {
	case <-obs.StopCh:
	default:
		close(obs.StopCh)
	}
}

func (obs *OutboxService) Loop() {
	ticker := time.NewTicker(400 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-obs.StopCh:
			return
		case <-ticker.C:
			obs.ProcessOutbox()
		case <-obs.NotifyCh:
			obs.ProcessOutbox()
		}
	}
}

func (obs *OutboxService) ProcessOutbox() {
	obs.Mu.Lock()
	defer obs.Mu.Unlock()

	now := time.Now().UnixMilli()
	var pending []*MessagePayload

	obs.Store.Mu.RLock()
	for _, msgs := range obs.Store.Messages {
		for _, m := range msgs {
			if m != nil && m.Outgoing && (m.Status == "SENDING" || m.Status == "PENDING") {
				pending = append(pending, m)
			}
		}
	}
	obs.Store.Mu.RUnlock()

	for _, m := range pending {
		// Requirement 1c: After 2 minutes, mark failed and keep it for manual retry
		if m.CreatedAt > 0 && now-m.CreatedAt > 2*60*1000 {
			m.Status = "FAILED"
			m.ErrorMessage = "Couldn't reach peer after 2 minutes of retries."
			obs.Store.UpdateMessage(m)
			obs.Store.WSHub.BroadcastTopic("/topic/messages", m)
			continue
		}

		// Wait until NextRetryTime
		if m.NextRetryTime > 0 && now < m.NextRetryTime {
			continue
		}

		targetPeerID := m.TargetPeerID
		if targetPeerID == "" {
			targetPeerID = m.To
		}

		// Check if target peer is online
		obs.Store.Mu.RLock()
		peer, exists := obs.Store.Peers[targetPeerID]
		if !exists {
			cleanIP := strings.Split(targetPeerID, ":")[0]
			for _, p := range obs.Store.Peers {
				if p.IPAddress == cleanIP {
					peer = p
					exists = true
					break
				}
			}
		}
		isOnline := exists && peer != nil && peer.Status == "ONLINE"
		obs.Store.Mu.RUnlock()

		if !isOnline {
			// Delay check while peer is offline
			m.NextRetryTime = now + 4000
			obs.Store.UpdateMessage(m)
			continue
		}

		m.AttemptCount++
		// Requirement 1b: Backoff: ~0.5s, 1s, 2s, then every 5s
		backoffMs := int64(500)
		if m.AttemptCount == 2 {
			backoffMs = 1000
		} else if m.AttemptCount == 3 {
			backoffMs = 2000
		} else if m.AttemptCount >= 4 {
			backoffMs = 5000
		}
		m.NextRetryTime = now + backoffMs

		err := obs.TcpService.AttemptDirectSend(m)
		if err == nil {
			m.Status = "DELIVERED"
			m.ErrorMessage = ""
			obs.Store.UpdateMessage(m)
			obs.Store.WSHub.BroadcastTopic("/topic/messages", m)
			log.Printf("[Outbox] Message %s delivered to %s on attempt %d", m.ID, targetPeerID, m.AttemptCount)
		} else {
			m.ErrorMessage = err.Error()
			obs.Store.UpdateMessage(m)
			if strings.Contains(err.Error(), "refused") || strings.Contains(err.Error(), "timeout") {
				obs.Store.SetPeerOffline(targetPeerID)
			}
		}
	}
}

type TCPMessaging struct {
	Learning interface{ RegisterTCPPeer(string, string) string }
	*transport.Service
	Store           *Store
	TypingCoalescer *TypingCoalescer
	Dedup           *Deduplicator
	Outbox          *OutboxService
}

func newTCPMessaging(cfg Config, store *Store) *TCPMessaging {
	network := transport.New(cfg, store, diagnosticForStore(store))
	tm := &TCPMessaging{Service: network, Store: store, Dedup: newDeduplicator(config.DedupCapacity)}
	network.Pool = transport.NewPeerConnectionPool(network)
	network.PeerDispatcher = transport.NewDispatcher(network)
	network.Sender = tm
	network.Receiver = tm
	network.Controls = tm
	tm.Learning = &discovery.LearnFromTCP{Cfg: cfg, Store: store}
	network.Learner = tm.Learning
	tm.TypingCoalescer = newTypingCoalescer(tm)
	store.Pool = network.Pool
	store.Prewarmer = tm
	tm.Outbox = newOutboxService(store, tm)
	network.Outbox = tm.Outbox
	store.Outbox = tm.Outbox
	return tm
}

func tcpRemoteIPv4(conn net.Conn) string { return netinfo.RemoteIPv4(conn) }

func (t *TCPMessaging) RegisterTCPPeer(ip, name string) string {
	return t.Learning.RegisterTCPPeer(ip, name)
}

func (t *TCPMessaging) SendMessage(msgID, targetPeerID, body, msgType string) (*MessagePayload, error) {
	return t.SendMessageObserved(msgID, targetPeerID, body, msgType, msgID)
}

func (t *TCPMessaging) SendMessageObserved(msgID, targetPeerID, body, msgType, diagnosticID string, acceptedAt ...time.Time) (*MessagePayload, error) {
	kind := "message"
	if msgType == "TYPING" {
		kind = "typing"
	}
	trace := t.Diagnostics.Begin(diagnosticID, kind, "sender", "TCP", targetPeerID)
	if len(acceptedAt) > 0 {
		trace.Mu.Lock()
		trace.Start = acceptedAt[0]
		trace.Last = acceptedAt[0]
		trace.Mu.Unlock()
	}
	trace.Mark("backend_accepted", "HTTP entry -> decoded request when invoked from HTTP; otherwise SendMessage entry")
	tRestRecv := time.Now()

	// Direct or typing: bypass queue if typing (Requirement 11)
	if msgType == "TYPING" {
		return t.SendDirect(msgID, targetPeerID, body, msgType, tRestRecv, trace)
	}

	return t.Service.DispatchMessage(msgID, targetPeerID, body, msgType, tRestRecv, trace)
}

func (t *TCPMessaging) SendDirect(msgID, targetPeerID, body, msgType string, tRestRecv time.Time, trace *DiagnosticTrace) (*MessagePayload, error) {
	peer, targetAddr, err := t.ResolveTargetPeer(targetPeerID)
	if err != nil {
		return nil, err
	}

	self := t.Store.GetSelfPeer()
	selfPeerID := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	canonicalID := strings.TrimSpace(msgID)
	if canonicalID == "" {
		canonicalID = fmt.Sprintf("msg-%d-%d", time.Now().UnixNano(), time.Now().UnixNano()%10000)
	}

	// Requirement 9: Sequence number allocated from Store
	var seq uint64
	if msgType != "TYPING" && msgType != "PING" {
		seq = t.Store.GetNextSeq(targetPeerID)
	}

	now := time.Now().UnixMilli()
	trace.Mark("dequeued", "worker started, resolving target and constructing payload")
	msg := &MessagePayload{
		DiagnosticID:  trace.EventID,
		ID:            canonicalID,
		Seq:           seq,
		Type:          msgType,
		From:          self.DisplayName,
		DisplayName:   self.DisplayName,
		SenderPeerID:  selfPeerID,
		To:            targetPeerID,
		TargetPeerID:  targetPeerID,
		Body:          body,
		Timestamp:     now,
		CreatedAt:     now,
		NextRetryTime: now + 500,
		AttemptCount:  1,
		Outgoing:      true,
		Status:        "SENDING",
	}

	// Requirement 1a: Persist outgoing message immediately to disk
	if msgType != "TYPING" && msgType != "PING" {
		t.Store.AddMessage(targetPeerID, msg)
	}

	if msgType == "TYPING" {
		payloadBytes, _ := json.Marshal(msg)
		payloadBytes = append(payloadBytes, '\n')
		return t.SendTypingDirect(targetAddr, payloadBytes, msg)
	}

	// 1. Attempt immediate delivery
	tDialStart := time.Now()
	directErr := t.AttemptDirectSendObserved(msg, trace)
	tAckDone := time.Now()

	if directErr == nil {
		msg.Status = "DELIVERED"
		msg.ErrorMessage = ""
		t.Store.UpdateMessage(msg)
		t.Store.WSHub.BroadcastTopic("/topic/messages", msg)

		totalMs := tAckDone.Sub(tRestRecv).Milliseconds()
		log.Printf("[HOP-TIMING][SENDER] msg=%s seq=%d total=%dms status=%s", msg.ID, msg.Seq, totalMs, msg.Status)

		t.Store.RecordHopTiming(HopTimings{
			MessageID:            msg.ID,
			SenderUIRecvToDialMs: tDialStart.Sub(tRestRecv).Milliseconds(),
			SenderTotalMs:        totalMs,
			RoundTripMs:          totalMs,
			Timestamp:            time.Now().UnixMilli(),
		})

		return msg, nil
	}

	// 2. Immediate delivery failed (peer offline / network blip): queued in persistent outbox!
	log.Printf("[Outbox] Direct send to %s failed (%v). Message %s queued for background retry.", targetPeerID, directErr, msg.ID)
	msg.Status = "SENDING"
	msg.ErrorMessage = fmt.Sprintf("Couldn't reach %s. Queued for automatic retry.", peer.DisplayName)
	t.Store.UpdateMessage(msg)
	t.Store.WSHub.BroadcastTopic("/topic/messages", msg)
	if t.Store.Outbox != nil {
		t.Store.Outbox.Trigger()
	}

	return msg, nil
}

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

func (t *TCPMessaging) MarkSeen(id string) bool   { return t.Dedup.MarkSeen(id) }
func (t *TCPMessaging) MarkRead(peer string)      { t.Store.MarkRead(peer) }
func (t *TCPMessaging) ClearMessages(peer string) { t.Store.ClearMessages(peer) }
func (t *TCPMessaging) ReceiveMessage(m MessagePayload, remoteIP string, self *Peer, trace *DiagnosticTrace) {
	trace.Mark("receiver_worker_started", "goroutine scheduled after ACK")
	canonicalPeerID := t.RegisterTCPPeer(remoteIP, m.From)
	trace.Mark("peer_registration_completed", "includes local interface/self checks and store lock")
	if canonicalPeerID == "" {
		canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
	}

	m.Outgoing = false
	m.Status = "DELIVERED"
	m.LocalReceiveTimestamp = time.Now().UnixMilli() // Requirement 10: Receiver's local receive time
	if m.ID == "" {
		m.ID = fmt.Sprintf("msg-%d", time.Now().UnixNano())
	}
	if m.Timestamp == 0 {
		m.Timestamp = m.LocalReceiveTimestamp
	}
	m.SenderPeerID = canonicalPeerID
	m.To = fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)

	t.Store.AddMessage(canonicalPeerID, &m)
	t.Store.WSHub.BroadcastTopic("/topic/peers", t.Store.GetAllPeers())
}
func (t *TCPMessaging) PublishTyping(canonicalPeerID string, msg MessagePayload, remoteIP, traceID string) {
	t.Store.WSHub.BroadcastTopic("/topic/typing", map[string]interface{}{
		"diagnosticId":        traceID,
		"diagnosticTransport": "TCP",
		"peerId":              canonicalPeerID,
		"from":                msg.From,
		"senderIp":            remoteIP,
		"targetPeerId":        msg.To,
		"isTyping":            msg.Body == "true" || msg.Body == "1",
		"event":               "typing",
		"timestamp":           time.Now().UnixMilli(),
	})
}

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
