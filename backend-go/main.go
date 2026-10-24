package main

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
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
	"sync/atomic"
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

type UDPDiscovery struct {
	Diagnostics   *DiagnosticLog `json:"-"`
	Cfg           Config         `json:"-"`
	Store         *Store         `json:"-"`
	Conn          *net.UDPConn   `json:"-"`
	IsSweeping    atomic.Bool    `json:"-"`
	AppearOffline atomic.Bool    `json:"-"`
	LastSent      atomic.Int64   `json:"-"`
	LastReceived  atomic.Int64   `json:"-"`
	PacketsSent   atomic.Uint64  `json:"-"`
	PacketsRecv   atomic.Uint64  `json:"-"`
	BindFailed    atomic.Bool    `json:"-"`
	StartTimeMs   int64          `json:"-"`

	TelemetryMu       sync.RWMutex     `json:"-"`
	LastRecvIP        string           `json:"-"`
	LastRecvType      string           `json:"-"`
	LastSentTarget    string           `json:"-"`
	DistinctSourceIPs map[string]int64 `json:"-"`
	LastReplySent     map[string]int64 `json:"-"`
	StopChan          chan struct{}    `json:"-"`
}

func newUDPDiscovery(cfg Config, store *Store) *UDPDiscovery {
	return &UDPDiscovery{
		Diagnostics:       diagnosticForStore(store),
		Cfg:               cfg,
		Store:             store,
		StartTimeMs:       time.Now().UnixMilli(),
		DistinctSourceIPs: make(map[string]int64),
		LastReplySent:     make(map[string]int64),
		StopChan:          make(chan struct{}),
	}
}

func (u *UDPDiscovery) SetAppearOffline(val bool) {
	u.AppearOffline.Store(val)
	if val {
		u.BroadcastPresence("BYE")
		log.Println("[DiscoveryService] Appear Offline enabled. Presence broadcasts paused.")
	} else {
		u.BroadcastPresence("HELLO")
		log.Println("[DiscoveryService] Appear Offline disabled. Presence broadcasts resumed.")
	}
}

func (u *UDPDiscovery) IsAppearOffline() bool {
	return u.AppearOffline.Load()
}

func (u *UDPDiscovery) Start() error {
	addr := &net.UDPAddr{IP: net.IPv4zero, Port: u.Cfg.DiscoveryPort}
	conn, err := net.ListenUDP("udp4", addr)
	if err != nil {
		u.BindFailed.Store(true)
		return fmt.Errorf("failed to bind UDP discovery port %d: %w", u.Cfg.DiscoveryPort, err)
	}
	u.Conn = conn
	u.BindFailed.Store(false)
	log.Printf("[DiscoveryService] UDP DatagramSocket bound on 0.0.0.0:%d", u.Cfg.DiscoveryPort)

	// 1. Launch listener goroutine
	go u.ListenLoop()

	// 2. Launch continuous periodic broadcast (announcements continue for as long as app runs)
	go func() {
		ticker := time.NewTicker(u.Cfg.BroadcastInterval)
		defer ticker.Stop()
		u.BroadcastPresence("HELLO")

		for {
			select {
			case <-u.StopChan:
				return
			case <-ticker.C:
				u.BroadcastPresence("HELLO")
			}
		}
	}()

	// 3. Launch periodic subnet sweep with backoff (frequent in first minute, then every 30-45s)
	go func() {
		time.Sleep(500 * time.Millisecond)
		u.TriggerSubnetSweep()

		for {
			elapsed := time.Since(time.UnixMilli(u.StartTimeMs))
			var waitInterval time.Duration
			if elapsed < 60*time.Second {
				waitInterval = 6 * time.Second
			} else {
				waitInterval = 30 * time.Second
			}

			select {
			case <-u.StopChan:
				return
			case <-time.After(waitInterval):
				u.TriggerSubnetSweep()
			}
		}
	}()

	// 4. Launch periodic stale peer pruning
	go func() {
		ticker := time.NewTicker(u.Cfg.PeerTimeout / 2)
		defer ticker.Stop()
		for {
			select {
			case <-u.StopChan:
				return
			case <-ticker.C:
				u.Store.PruneStalePeers(u.Cfg.PeerTimeout)
			}
		}
	}()

	return nil
}

func (u *UDPDiscovery) Stop() {
	select {
	case <-u.StopChan:
		return
	default:
		close(u.StopChan)
	}

	// Immediate departure announcement
	u.BroadcastPresence("BYE")

	// Direct BYE to all known online peers
	u.Store.Mu.RLock()
	peersToNotify := make([]string, 0, len(u.Store.Peers))
	for _, p := range u.Store.Peers {
		if p.Status == "ONLINE" && p.IPAddress != "" {
			peersToNotify = append(peersToNotify, p.IPAddress)
		}
	}
	u.Store.Mu.RUnlock()

	for _, ip := range peersToNotify {
		u.SendDirectPresence(ip, "BYE")
	}

	if u.Conn != nil {
		_ = u.Conn.Close()
	}
}

func (u *UDPDiscovery) ListenLoop() {
	buf := make([]byte, 4096)
	for {
		n, remoteAddr, err := u.Conn.ReadFromUDP(buf)
		if err != nil {
			select {
			case <-u.StopChan:
				return
			default:
				time.Sleep(100 * time.Millisecond)
				continue
			}
		}

		senderIP := remoteAddr.IP.String()
		u.HandleIncomingPacket(buf[:n], senderIP)
	}
}

func (u *UDPDiscovery) HandleIncomingPacket(data []byte, senderIP string) {
	readAt := time.Now()
	now := time.Now().UnixMilli()
	u.PacketsRecv.Add(1)
	u.LastReceived.Store(now)

	var packet PresencePacket
	if err := json.Unmarshal(data, &packet); err != nil {
		return
	}

	peerIP := packet.AdvertisedIP
	if peerIP == "" || peerIP == "127.0.0.1" || peerIP == "localhost" || peerIP == "0.0.0.0" {
		peerIP = senderIP
	}

	// Strictly verify self: compare instance ID and local interface IPs (never filter by hostname alone!)
	if packet.ID == u.Store.InstanceID || u.Store.IsSelfPeer(peerIP, packet.TCPPort) || u.Store.IsSelfPeer(senderIP, packet.TCPPort) {
		return
	}

	// Backward-compatible packet type normalization:
	// HELLO: "HELLO", "ONLINE", "PING", or empty with Status == "ONLINE"
	// REPLY: "REPLY", "PONG", "ACK"
	// BYE: "BYE", "LEAVING", "OFFLINE"
	rawType := strings.ToUpper(strings.TrimSpace(packet.Type))
	rawStatus := strings.ToUpper(strings.TrimSpace(packet.Status))
	normType := "HELLO"

	if rawType == "TYPING" {
		normType = "TYPING"
	} else if rawType == "REPLY" || rawType == "PONG" || rawType == "ACK" {
		normType = "REPLY"
	} else if rawType == "BYE" || rawType == "LEAVING" || rawStatus == "OFFLINE" {
		normType = "BYE"
	} else if rawType == "HELLO" || rawType == "ONLINE" || rawType == "PING" || rawStatus == "ONLINE" {
		normType = "HELLO"
	}

	// Update telemetry
	u.TelemetryMu.Lock()
	u.LastRecvIP = senderIP
	u.LastRecvType = normType
	u.DistinctSourceIPs[senderIP] = now
	u.TelemetryMu.Unlock()

	peerPort := packet.TCPPort
	if peerPort <= 0 {
		peerPort = u.Cfg.TCPPort
	}
	peerID := fmt.Sprintf("%s:%d", peerIP, peerPort)

	if normType == "TYPING" {
		trace := u.Diagnostics.Begin(packet.DiagnosticID, "typing", "receiver", "UDP", senderIP)
		trace.Mark("read_and_parsed", fmt.Sprintf("parse and presence checks %.3fms", float64(time.Since(readAt).Microseconds())/1000))
		trace.Mark("ack_not_applicable", "UDP typing is fire-and-forget")
		isTyping := packet.Body == "true" || packet.Body == "1"
		u.Store.Mu.Lock()
		if p, ok := u.Store.Peers[peerID]; ok {
			p.Status = "ONLINE"
			p.LastSeenEpochMs = now
		}
		u.Store.Mu.Unlock()
		u.Store.WSHub.BroadcastTopic("/topic/typing", map[string]interface{}{
			"diagnosticId":        trace.EventID,
			"diagnosticTransport": "UDP",
			"peerId":              peerID,
			"from":                packet.DisplayName,
			"senderIp":            peerIP,
			"targetPeerId":        packet.TargetPeerID,
			"isTyping":            isTyping,
			"event":               "typing",
			"timestamp":           now,
		})
		return
	}

	if normType == "BYE" {
		u.Store.Mu.Lock()
		if p, ok := u.Store.Peers[peerID]; ok {
			p.Status = "OFFLINE"
			p.LastSeenEpochMs = now
		}
		u.Store.Mu.Unlock()
		u.Store.WSHub.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())
		return
	}

	// Peer is ONLINE (learned from HELLO or REPLY)
	dispName := strings.TrimSpace(packet.DisplayName)
	if dispName == "" {
		dispName = strings.TrimSpace(packet.Hostname)
	}
	if dispName == "" {
		dispName = fmt.Sprintf("Peer (%s)", peerIP)
	}

	peer := &Peer{
		ID:              peerID,
		DisplayName:     dispName,
		IPAddress:       peerIP,
		TCPPort:         peerPort,
		Status:          "ONLINE",
		LastSeenEpochMs: now,
		Hostname:        packet.Hostname,
	}

	isNew := u.Store.UpsertPeer(peer)
	if isNew {
		log.Printf("[DiscoveryService] Discovered online peer via %s: '%s' (%s:%d)", normType, peer.DisplayName, peer.IPAddress, peer.TCPPort)
	}
	u.Store.WSHub.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())

	// Requirement 4: Pre-warm TCP connection in background when a peer is discovered
	if u.Store.Prewarmer != nil {
		u.Store.Prewarmer.Prewarm(peerID)
	}

	// Two-way handshake execution:
	// When we receive a HELLO (presence packet) from an unknown or offline peer,
	// send a direct REPLY packet directly to that peer's IP on discovery port,
	// so the sender learns about us even if it cannot hear our broadcasts.
	// PREVENT REPLY LOOPS: Reply ONLY to HELLO-type packets, NEVER to REPLY-type packets,
	// and rate-limit replies to at most once per 2.5 seconds per peer IP.
	if normType == "HELLO" && !u.AppearOffline.Load() {
		u.TelemetryMu.Lock()
		lastReply := u.LastReplySent[peerIP]
		shouldReply := (now - lastReply) > 2500
		if shouldReply {
			u.LastReplySent[peerIP] = now
		}
		u.TelemetryMu.Unlock()

		if shouldReply {
			u.SendDirectPresence(peerIP, "REPLY")

			// Also initiate a quick TCP ping if this is a newly discovered peer,
			// ensuring bidirectional registration across both UDP and TCP channels!
			if isNew {
				go func(ip string, port int) {
					self := u.Store.GetSelfPeer()
					_, _ = tcpPingPeer(ip, port, 1500*time.Millisecond, self, u.Store.InstanceID)
				}(peerIP, peerPort)
			}
		}
	}
}

func (u *UDPDiscovery) BroadcastPresence(packetType string) {
	if u.Conn == nil {
		return
	}
	if (packetType == "ONLINE" || packetType == "HELLO") && u.AppearOffline.Load() {
		return
	}
	self := u.Store.GetSelfPeer()
	packet := PresencePacket{
		ID:           u.Store.InstanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         packetType,
	}
	if packetType == "BYE" || packetType == "LEAVING" {
		packet.Status = "OFFLINE"
	}

	bytes, err := json.Marshal(packet)
	if err != nil {
		return
	}

	now := time.Now().UnixMilli()
	u.LastSent.Store(now)
	u.PacketsSent.Add(1)

	u.TelemetryMu.Lock()
	u.LastSentTarget = fmt.Sprintf("Broadcast (255.255.255.255:%d)", u.Cfg.DiscoveryPort)
	u.TelemetryMu.Unlock()

	// 1. General IPv4 broadcast
	bcastAddr := &net.UDPAddr{IP: net.IPv4bcast, Port: u.Cfg.DiscoveryPort}
	_, _ = u.Conn.WriteToUDP(bytes, bcastAddr)

	// 2. Interface subnet broadcasts
	ifaces, _ := net.Interfaces()
	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil {
				ip4 := ipnet.IP.To4()
				mask := ipnet.Mask
				var mask4 []byte
				if len(mask) == 4 {
					mask4 = mask
				} else if len(mask) == 16 {
					mask4 = mask[12:]
				}
				if len(mask4) == 4 {
					bcast := net.IPv4(
						ip4[0]|^mask4[0],
						ip4[1]|^mask4[1],
						ip4[2]|^mask4[2],
						ip4[3]|^mask4[3],
					)
					_, _ = u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: bcast, Port: u.Cfg.DiscoveryPort})
				}
			}
		}
	}
}

func (u *UDPDiscovery) SendDirectPresence(ip string, packetType string) {
	if u.Conn == nil || ip == "" {
		return
	}
	parsed := net.ParseIP(strings.TrimSpace(ip))
	if parsed == nil {
		return
	}

	self := u.Store.GetSelfPeer()
	packet := PresencePacket{
		ID:           u.Store.InstanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         packetType,
	}
	if packetType == "BYE" {
		packet.Status = "OFFLINE"
	}
	bytes, _ := json.Marshal(packet)

	now := time.Now().UnixMilli()
	u.LastSent.Store(now)
	u.PacketsSent.Add(1)

	targetAddr := fmt.Sprintf("%s:%d", ip, u.Cfg.DiscoveryPort)
	u.TelemetryMu.Lock()
	u.LastSentTarget = targetAddr
	u.TelemetryMu.Unlock()

	_, _ = u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.Cfg.DiscoveryPort})
}

func (u *UDPDiscovery) SendDirectTyping(targetIP string, isTyping bool, targetPeerID string, trace *DiagnosticTrace) {
	trace.Mark("udp_dispatch_started", "target resolved")
	if u.Conn == nil || targetIP == "" {
		trace.Mark("not_written", "UDP socket or target unavailable")
		return
	}
	parsed := net.ParseIP(strings.TrimSpace(targetIP))
	if parsed == nil {
		return
	}
	self := u.Store.GetSelfPeer()
	isTypingStr := "false"
	if isTyping {
		isTypingStr = "true"
	}
	packet := PresencePacket{
		DiagnosticID: trace.EventID,
		ID:           u.Store.InstanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         "TYPING",
		Body:         isTypingStr,
		TargetPeerID: targetPeerID,
	}
	bytes, _ := json.Marshal(packet)

	now := time.Now().UnixMilli()
	u.LastSent.Store(now)
	u.PacketsSent.Add(1)

	targetAddr := fmt.Sprintf("%s:%d", targetIP, u.Cfg.DiscoveryPort)
	u.TelemetryMu.Lock()
	u.LastSentTarget = targetAddr
	u.TelemetryMu.Unlock()

	trace.Attempt(targetAddr, false)
	_, err := u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.Cfg.DiscoveryPort})
	trace.Failure(err)
	trace.Mark("write_completed", "UDP write completed; no delivery acknowledgement")
	if err == nil {
		trace.Mark("written", "UDP, local source address chosen by OS is NOT VERIFIED")
	}
}

func (u *UDPDiscovery) TriggerSubnetSweep() {
	if u.Conn == nil || u.AppearOffline.Load() || !u.IsSweeping.CompareAndSwap(false, true) {
		return
	}
	defer u.IsSweeping.Store(false)

	activeIP := u.Store.GetActiveIP()
	if activeIP == "" || strings.HasPrefix(activeIP, "127.") {
		return
	}
	parsed := net.ParseIP(activeIP).To4()
	if parsed == nil {
		return
	}

	self := u.Store.GetSelfPeer()
	packet := PresencePacket{
		ID:           u.Store.InstanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         "HELLO",
	}
	bytes, _ := json.Marshal(packet)

	// Sweep the /24 subnet (1..254) with UDP HELLO datagrams
	selfHost := int(parsed[3])
	for host := 1; host <= 254; host++ {
		if host == selfHost {
			continue
		}
		targetIP := net.IPv4(parsed[0], parsed[1], parsed[2], byte(host))
		_, _ = u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: targetIP, Port: u.Cfg.DiscoveryPort})

		if host > 40 && host%25 == 0 {
			time.Sleep(2 * time.Millisecond)
		}
	}

	// Active TCP 8889 sweep: for environments where UDP broadcast is blocked by router isolation or firewall
	go func() {
		sem := make(chan struct{}, 8)
		for host := 1; host <= 254; host++ {
			if host == selfHost {
				continue
			}
			tIP := fmt.Sprintf("%d.%d.%d.%d", parsed[0], parsed[1], parsed[2], host)
			sem <- struct{}{}
			go func(ip string) {
				defer func() { <-sem }()
				ok, name := tcpPingPeer(ip, u.Cfg.TCPPort, 250*time.Millisecond, self, u.Store.InstanceID)
				if !ok {
					return
				}
				display := name
				if display == "" {
					display = fmt.Sprintf("Peer (%s)", ip)
				}
				peerKey := fmt.Sprintf("%s:%d", ip, u.Cfg.TCPPort)
				u.Store.Mu.Lock()
				if existing, ok := u.Store.Peers[peerKey]; ok {
					existing.Status = "ONLINE"
					existing.LastSeenEpochMs = time.Now().UnixMilli()
					if name != "" {
						existing.DisplayName = name
					}
				} else {
					u.Store.Peers[peerKey] = &Peer{
						ID:              peerKey,
						DisplayName:     display,
						IPAddress:       ip,
						TCPPort:         u.Cfg.TCPPort,
						Status:          "ONLINE",
						LastSeenEpochMs: time.Now().UnixMilli(),
					}
				}
				u.Store.Mu.Unlock()
				u.Store.WSHub.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())
				u.SendDirectPresence(ip, "HELLO")
			}(tIP)
		}
	}()
}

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
	network.Learner = tm
	tm.TypingCoalescer = newTypingCoalescer(tm)
	store.Pool = network.Pool
	store.Prewarmer = tm
	tm.Outbox = newOutboxService(store, tm)
	network.Outbox = tm.Outbox
	store.Outbox = tm.Outbox
	return tm
}

func tcpRemoteIPv4(conn net.Conn) string { return netinfo.RemoteIPv4(conn) }

func (t *TCPMessaging) RegisterTCPPeer(remoteIP, displayName string) string {
	if remoteIP == "" || t.Store.IsSelfPeer(remoteIP, t.Cfg.TCPPort) {
		return ""
	}
	canonicalPeerID := fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
	if displayName == "" {
		displayName = fmt.Sprintf("Peer (%s)", remoteIP)
	}
	t.Store.Mu.Lock()
	if p, ok := t.Store.Peers[canonicalPeerID]; ok {
		p.Status = "ONLINE"
		p.LastSeenEpochMs = time.Now().UnixMilli()
		if displayName != "" && !strings.HasPrefix(displayName, "Peer (") {
			p.DisplayName = displayName
		}
	} else {
		t.Store.Peers[canonicalPeerID] = &Peer{
			ID:              canonicalPeerID,
			DisplayName:     displayName,
			IPAddress:       remoteIP,
			TCPPort:         t.Cfg.TCPPort,
			Status:          "ONLINE",
			LastSeenEpochMs: time.Now().UnixMilli(),
		}
	}
	t.Store.Mu.Unlock()
	return canonicalPeerID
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
