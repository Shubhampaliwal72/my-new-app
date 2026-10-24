package main

import (
	"bufio"
	"crypto/sha1"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/storage"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

type Config = config.Config

type Peer = domain.Peer

type MessagePayload = domain.MessagePayload

// PresencePacket represents a UDP discovery broadcast packet or direct datagram
type PresencePacket struct {
	DiagnosticID string          `json:"diagnosticId,omitempty"`
	ID           string          `json:"id"`
	DisplayName  string          `json:"displayName"`
	TCPPort      int             `json:"tcpPort"`
	Status       string          `json:"status"`
	Hostname     string          `json:"hostname"`
	AdvertisedIP string          `json:"advertisedIp"`
	Type         string          `json:"type,omitempty"` // PING, PONG, LEAVING, MESSAGE, ACK, TYPING
	Message      *MessagePayload `json:"message,omitempty"`
	Body         string          `json:"body,omitempty"`
	TargetPeerID string          `json:"targetPeerId,omitempty"`
}

type SendMessageRequest = domain.SendMessageRequest

type Profile = domain.Profile

type HopTimings = domain.HopTimings

func collectLocalIPv4() map[string]struct{} {
	set := map[string]struct{}{
		"127.0.0.1": {},
		"localhost": {},
		"0.0.0.0":   {},
		"::1":       {},
	}
	ifaces, err := net.Interfaces()
	if err != nil {
		return set
	}
	for _, iface := range ifaces {
		addrs, _ := iface.Addrs()
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil {
				set[ipnet.IP.To4().String()] = struct{}{}
			}
		}
	}
	return set
}

// -------------------------------------------------------------
// Network Interface Resolution
// -------------------------------------------------------------

func resolveLocalIPv4() string {
	// 1. Try OS kernel routing table probe (0 packets sent, queries default gateway interface)
	for _, target := range []string{"8.8.8.8:80", "1.1.1.1:80", "224.0.0.1:80"} {
		if conn, err := net.DialTimeout("udp4", target, 100*time.Millisecond); err == nil {
			localAddr, ok := conn.LocalAddr().(*net.UDPAddr)
			_ = conn.Close()
			if ok && localAddr != nil && localAddr.IP.To4() != nil && !localAddr.IP.IsLoopback() {
				ipStr := localAddr.IP.String()
				if !strings.HasPrefix(ipStr, "169.254.") && !strings.HasPrefix(ipStr, "127.") {
					return ipStr
				}
			}
		}
	}

	// 2. Query local network interfaces in-memory
	ifaces, err := net.Interfaces()
	if err != nil {
		return "127.0.0.1"
	}

	type candidate struct {
		Ip       string `json:"-"`
		Priority int    `json:"-"`
	}
	var candidates []candidate

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		// Exclude virtual bridges
		if strings.Contains(name, "docker") || strings.Contains(name, "veth") ||
			strings.Contains(name, "vbox") || strings.Contains(name, "vmware") ||
			strings.Contains(name, "wsl") || strings.Contains(name, "hyper-v") {
			continue
		}

		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}

		for _, addr := range addrs {
			var ip net.IP
			switch v := addr.(type) {
			case *net.IPNet:
				ip = v.IP
			case *net.IPAddr:
				ip = v.IP
			}
			if ip == nil || ip.IsLoopback() || ip.To4() == nil {
				continue
			}
			ipStr := ip.String()
			if strings.HasPrefix(ipStr, "169.254.") || ipStr == "0.0.0.0" {
				continue
			}

			priority := 10
			isWifiOrHotspot := strings.Contains(name, "wi-fi") || strings.Contains(name, "wifi") ||
				strings.Contains(name, "wlan") || strings.Contains(name, "hotspot") || strings.Contains(name, "rndis")
			isEthernet := strings.Contains(name, "eth") || strings.Contains(name, "en") ||
				strings.Contains(name, "ethernet")

			is192 := strings.HasPrefix(ipStr, "192.168.")
			is10 := strings.HasPrefix(ipStr, "10.")
			is172 := strings.HasPrefix(ipStr, "172.")

			if isWifiOrHotspot && (is192 || is10 || is172) {
				priority = 1
			} else if isEthernet && (is192 || is10 || is172) {
				priority = 2
			} else if is192 || is10 || is172 {
				priority = 3
			} else if isWifiOrHotspot || isEthernet {
				priority = 4
			}

			candidates = append(candidates, candidate{Ip: ipStr, Priority: priority})
		}
	}

	if len(candidates) > 0 {
		best := candidates[0]
		for _, c := range candidates[1:] {
			if c.Priority < best.Priority {
				best = c
			}
		}
		return best.Ip
	}

	return "127.0.0.1"
}

func getAllAdapters() []map[string]interface{} {
	result := make([]map[string]interface{}, 0)
	ifaces, err := net.Interfaces()
	if err != nil {
		return result
	}

	for _, iface := range ifaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, err := iface.Addrs()
		if err != nil {
			continue
		}
		for _, a := range addrs {
			if ipnet, ok := a.(*net.IPNet); ok && ipnet.IP.To4() != nil && !ipnet.IP.IsLoopback() {
				ip := ipnet.IP.String()
				if !strings.HasPrefix(ip, "169.254.") {
					name := iface.Name
					isPreferred := strings.Contains(strings.ToLower(name), "wi-fi") || strings.Contains(strings.ToLower(name), "wifi") || strings.Contains(strings.ToLower(name), "ethernet")
					result = append(result, map[string]interface{}{
						"name":        name,
						"ip":          ip,
						"hasGateway":  true,
						"isPreferred": isPreferred,
					})
				}
			}
		}
	}
	return result
}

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

func tcpPingPeer(ip string, port int, timeout time.Duration, self *Peer, instanceID string) (bool, string) {
	if self == nil || ip == "" {
		return false, ""
	}
	dialer := net.Dialer{Timeout: timeout}
	conn, err := dialer.Dial("tcp", net.JoinHostPort(ip, strconv.Itoa(port)))
	if err != nil {
		return false, ""
	}
	defer conn.Close()
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
	}
	_ = conn.SetDeadline(time.Now().Add(timeout))

	payload := MessagePayload{
		ID:           instanceID,
		Type:         "PING",
		From:         self.DisplayName,
		DisplayName:  self.DisplayName,
		SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
		AdvertisedIP: self.IPAddress,
		TCPPort:      self.TCPPort,
		Timestamp:    time.Now().UnixMilli(),
	}
	bytes, err := json.Marshal(payload)
	if err != nil {
		return false, ""
	}
	if _, err := conn.Write(append(bytes, '\n')); err != nil {
		return false, ""
	}
	ack, err := bufio.NewReader(conn).ReadBytes('\n')
	if err != nil || len(ack) == 0 {
		return false, ""
	}
	var reply MessagePayload
	name := ""
	if json.Unmarshal(ack, &reply) == nil {
		name = reply.DisplayName
		if name == "" {
			name = reply.From
		}
	}
	return true, name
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

type PooledConn struct {
	PeerID          string        `json:"-"`
	TargetAddr      string        `json:"-"`
	Conn            net.Conn      `json:"-"`
	Reader          *bufio.Reader `json:"-"`
	CreatedAt       time.Time     `json:"-"`
	LastUsedAt      time.Time     `json:"-"`
	LastHeartbeatAt time.Time     `json:"-"`
	LastRTTMs       int64         `json:"-"`
	MissedPings     int           `json:"-"`
	IsAlive         bool          `json:"-"`
	Mu              sync.Mutex    `json:"-"`
}

type ConnectionPoolStats struct {
	PeerID            string `json:"peerId"`
	TargetAddr        string `json:"targetAddr"`
	AgeSeconds        int64  `json:"ageSeconds"`
	IdleSeconds       int64  `json:"idleSeconds"`
	LastHeartbeatTime string `json:"lastHeartbeatTime"`
	MissedPings       int    `json:"missedPings"`
	RoundTripMs       int64  `json:"roundTripMs"`
	Status            string `json:"status"`
}

type PeerConnectionPool struct {
	Tm               *TCPMessaging          `json:"-"`
	Mu               sync.RWMutex           `json:"-"`
	Conns            map[string]*PooledConn `json:"-"`
	RetriesPerformed atomic.Int64           `json:"-"`
	StopCh           chan struct{}          `json:"-"`
}

func newPeerConnectionPool(tm *TCPMessaging) *PeerConnectionPool {
	p := &PeerConnectionPool{
		Tm:     tm,
		Conns:  make(map[string]*PooledConn),
		StopCh: make(chan struct{}),
	}
	go p.HeartbeatLoop()
	return p
}

func (p *PeerConnectionPool) DialTCP(targetAddr string, timeout time.Duration) (net.Conn, *bufio.Reader, error) {
	d := net.Dialer{
		Timeout:   timeout,
		KeepAlive: 15 * time.Second, // 3a: TCP Keepalive on all connections (10-15s)
	}
	conn, err := d.Dial("tcp", targetAddr)
	if err != nil {
		return nil, nil, err
	}
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
		_ = tcpConn.SetKeepAlive(true)
		_ = tcpConn.SetKeepAlivePeriod(15 * time.Second)
	}
	// Buffer large enough for high-throughput and long messages (256 KB)
	reader := bufio.NewReaderSize(conn, 256*1024)
	return conn, reader, nil
}

func (p *PeerConnectionPool) GetOrCreate(peerID, targetAddr string) (*PooledConn, error) {
	p.Mu.Lock()
	if pc, exists := p.Conns[targetAddr]; exists && pc.IsAlive {
		p.Mu.Unlock()
		return pc, nil
	}
	p.Mu.Unlock()

	conn, reader, err := p.DialTCP(targetAddr, 2*time.Second)
	if err != nil {
		return nil, err
	}

	pc := &PooledConn{
		PeerID:          peerID,
		TargetAddr:      targetAddr,
		Conn:            conn,
		Reader:          reader,
		CreatedAt:       time.Now(),
		LastUsedAt:      time.Now(),
		LastHeartbeatAt: time.Now(),
		IsAlive:         true,
	}

	p.Mu.Lock()
	if existing, ok := p.Conns[targetAddr]; ok && existing.IsAlive {
		p.Mu.Unlock()
		_ = conn.Close()
		return existing, nil
	}
	p.Conns[targetAddr] = pc
	if peerID != "" && peerID != targetAddr {
		p.Conns[peerID] = pc
	}
	p.Mu.Unlock()

	return pc, nil
}

func (p *PeerConnectionPool) Remove(target string) {
	p.Mu.Lock()
	defer p.Mu.Unlock()
	pc, ok := p.Conns[target]
	if !ok {
		return
	}
	pc.Mu.Lock()
	pc.IsAlive = false
	if pc.Conn != nil {
		_ = pc.Conn.Close()
	}
	pc.Mu.Unlock()

	delete(p.Conns, pc.TargetAddr)
	if pc.PeerID != "" {
		delete(p.Conns, pc.PeerID)
	}
}

func (p *PeerConnectionPool) ResetAll() {
	p.Mu.Lock()
	defer p.Mu.Unlock()
	for _, pc := range p.Conns {
		pc.Mu.Lock()
		pc.IsAlive = false
		if pc.Conn != nil {
			_ = pc.Conn.Close()
		}
		pc.Mu.Unlock()
	}
	p.Conns = make(map[string]*PooledConn)
	log.Printf("[P2P-Pool] Reset all pooled connections.")
}

func (p *PeerConnectionPool) Prewarm(peerID, targetAddr string) {
	go func() {
		p.Mu.RLock()
		if pc, exists := p.Conns[targetAddr]; exists && pc.IsAlive {
			p.Mu.RUnlock()
			return
		}
		p.Mu.RUnlock()

		pc, err := p.GetOrCreate(peerID, targetAddr)
		if err == nil && pc != nil {
			log.Printf("[P2P-Pool] Successfully pre-warmed connection to %s (%s)", peerID, targetAddr)
		}
	}()
}

func (p *PeerConnectionPool) Count() int {
	p.Mu.RLock()
	defer p.Mu.RUnlock()
	seen := make(map[*PooledConn]bool)
	for _, pc := range p.Conns {
		if pc != nil && pc.IsAlive {
			seen[pc] = true
		}
	}
	return len(seen)
}

func (p *PeerConnectionPool) GetStats() []ConnectionPoolStats {
	p.Mu.RLock()
	defer p.Mu.RUnlock()
	now := time.Now()
	seen := make(map[*PooledConn]bool)
	stats := make([]ConnectionPoolStats, 0)

	for _, pc := range p.Conns {
		if pc == nil || seen[pc] {
			continue
		}
		seen[pc] = true
		status := "HEALTHY"
		if !pc.IsAlive {
			status = "CLOSED"
		} else if pc.MissedPings > 0 {
			status = "DEGRADED"
		}

		stats = append(stats, ConnectionPoolStats{
			PeerID:            pc.PeerID,
			TargetAddr:        pc.TargetAddr,
			AgeSeconds:        int64(now.Sub(pc.CreatedAt).Seconds()),
			IdleSeconds:       int64(now.Sub(pc.LastUsedAt).Seconds()),
			LastHeartbeatTime: pc.LastHeartbeatAt.Format("15:04:05"),
			MissedPings:       pc.MissedPings,
			RoundTripMs:       pc.LastRTTMs,
			Status:            status,
		})
	}
	return stats
}

// 3b: Application-level heartbeat on idle connections (tiny PING every ~10s, expect PONG, close after 2 missed)
func (p *PeerConnectionPool) HeartbeatLoop() {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-p.StopCh:
			return
		case <-ticker.C:
			p.CheckHeartbeats()
		}
	}
}

func (p *PeerConnectionPool) CheckHeartbeats() {
	p.Mu.RLock()
	uniqueConns := make(map[*PooledConn]struct{})
	for _, pc := range p.Conns {
		if pc != nil && pc.IsAlive {
			uniqueConns[pc] = struct{}{}
		}
	}
	p.Mu.RUnlock()

	now := time.Now()
	for pc := range uniqueConns {
		if now.Sub(pc.LastUsedAt) < 8*time.Second {
			continue // Active recently, skip ping
		}

		go func(conn *PooledConn) {
			conn.Mu.Lock()
			defer conn.Mu.Unlock()
			if !conn.IsAlive || conn.Conn == nil {
				return
			}

			self := p.Tm.Store.GetSelfPeer()
			pingPayload, _ := json.Marshal(MessagePayload{
				Type:         "PING",
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
			})

			_ = conn.Conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
			_ = conn.Conn.SetReadDeadline(time.Now().Add(2 * time.Second))

			tPing := time.Now()
			_, err := conn.Conn.Write(append(pingPayload, '\n'))
			if err != nil {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					p.Remove(conn.TargetAddr)
				}
				return
			}

			line, err := conn.Reader.ReadBytes('\n')
			if err != nil || len(line) == 0 {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					p.Remove(conn.TargetAddr)
				}
				return
			}

			conn.MissedPings = 0
			conn.LastHeartbeatAt = time.Now()
			conn.LastRTTMs = time.Since(tPing).Milliseconds()
		}(pc)
	}
}

// -------------------------------------------------------------
// TCP Messaging Service (P2P Sockets with strict timeouts)
// -------------------------------------------------------------

type OutboundTask struct {
	Trace        *DiagnosticTrace        `json:"-"`
	MsgID        string                  `json:"-"`
	TargetPeerID string                  `json:"-"`
	Body         string                  `json:"-"`
	MsgType      string                  `json:"-"`
	TRestRecv    time.Time               `json:"-"`
	ResultCh     chan *SendMessageResult `json:"-"`
}

type SendMessageResult struct {
	Msg *MessagePayload `json:"-"`
	Err error           `json:"-"`
}

type PeerDispatcher struct {
	Tm        *TCPMessaging                 `json:"-"`
	Mu        sync.Mutex                    `json:"-"`
	PeerChans map[string]chan *OutboundTask `json:"-"`
}

func newPeerDispatcher(tm *TCPMessaging) *PeerDispatcher {
	return &PeerDispatcher{
		Tm:        tm,
		PeerChans: make(map[string]chan *OutboundTask),
	}
}

func (pd *PeerDispatcher) GetOrCreatePeerChan(targetPeerID string) chan *OutboundTask {
	pd.Mu.Lock()
	defer pd.Mu.Unlock()

	cleanID := targetPeerID
	if ch, ok := pd.PeerChans[cleanID]; ok {
		return ch
	}
	ch := make(chan *OutboundTask, 64)
	pd.PeerChans[cleanID] = ch
	go pd.Worker(cleanID, ch)
	return ch
}

func (pd *PeerDispatcher) Worker(peerID string, ch chan *OutboundTask) {
	for task := range ch {
		msg, err := pd.Tm.SendDirect(task.MsgID, task.TargetPeerID, task.Body, task.MsgType, task.TRestRecv, task.Trace)
		if task.ResultCh != nil {
			task.ResultCh <- &SendMessageResult{Msg: msg, Err: err}
		}
	}
}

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
	Diagnostics     *DiagnosticLog      `json:"-"`
	Cfg             Config              `json:"-"`
	Store           *Store              `json:"-"`
	Listener        net.Listener        `json:"-"`
	StopChan        chan struct{}       `json:"-"`
	PeerDispatcher  *PeerDispatcher     `json:"-"`
	TypingCoalescer *TypingCoalescer    `json:"-"`
	Pool            *PeerConnectionPool `json:"-"`
	Dedup           *Deduplicator       `json:"-"`
	Outbox          *OutboxService      `json:"-"`
}

func newTCPMessaging(cfg Config, store *Store) *TCPMessaging {
	tm := &TCPMessaging{
		Diagnostics: diagnosticForStore(store),
		Cfg:         cfg,
		Store:       store,
		StopChan:    make(chan struct{}),
		Dedup:       newDeduplicator(1000), // Keep last 1,000 IDs per peer (Requirement 2c)
	}
	tm.Pool = newPeerConnectionPool(tm)
	tm.PeerDispatcher = newPeerDispatcher(tm)
	tm.TypingCoalescer = newTypingCoalescer(tm)
	store.Pool = tm.Pool
	store.Prewarmer = tm
	tm.Outbox = newOutboxService(store, tm)
	store.Outbox = tm.Outbox
	return tm
}

func (t *TCPMessaging) Start() error {
	l, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", t.Cfg.TCPPort))
	if err != nil {
		return fmt.Errorf("failed to bind TCP port %d: %w", t.Cfg.TCPPort, err)
	}
	t.Listener = l
	log.Printf("[MessagingService] TCP ServerSocket bound on 0.0.0.0:%d", t.Cfg.TCPPort)

	go t.AcceptLoop()
	return nil
}

func (t *TCPMessaging) Stop() {
	close(t.StopChan)
	if t.Outbox != nil {
		t.Outbox.Stop()
	}
	if t.Listener != nil {
		_ = t.Listener.Close()
	}
	if t.Pool != nil {
		close(t.Pool.StopCh)
		t.Pool.ResetAll()
	}
}

func (t *TCPMessaging) AcceptLoop() {
	for {
		conn, err := t.Listener.Accept()
		if err != nil {
			select {
			case <-t.StopChan:
				return
			default:
				time.Sleep(50 * time.Millisecond)
				continue
			}
		}
		go t.HandleIncomingConnection(conn)
	}
}

func tcpRemoteIPv4(conn net.Conn) string {
	host, _, err := net.SplitHostPort(conn.RemoteAddr().String())
	if err != nil {
		return conn.RemoteAddr().String()
	}
	if ip := net.ParseIP(host); ip != nil {
		if v4 := ip.To4(); v4 != nil {
			return v4.String()
		}
		return ip.String()
	}
	return host
}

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

func (t *TCPMessaging) HandleIncomingConnection(conn net.Conn) {
	defer conn.Close()
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
		_ = tcpConn.SetKeepAlive(true)
		_ = tcpConn.SetKeepAlivePeriod(15 * time.Second)
	}

	// 256 KB buffer for high-throughput single-read line framing (Requirement 7b)
	reader := bufio.NewReaderSize(conn, 256*1024)

	for {
		_ = conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		readStarted := time.Now()
		line, err := reader.ReadBytes('\n')
		readDone := time.Now()
		if err != nil {
			return
		}
		if len(line) == 0 {
			continue
		}

		var msg MessagePayload
		if err := json.Unmarshal(line, &msg); err != nil {
			continue
		}

		var trace *DiagnosticTrace
		kind := "message"
		if strings.EqualFold(msg.Type, "TYPING") {
			kind = "typing"
		}
		if kind == "typing" || (msg.Type != "PING" && msg.Type != "PROBE" && msg.Type != "READ_RECEIPT" && msg.Type != "CLEAR_CHAT") {
			id := msg.DiagnosticID
			if id == "" {
				id = msg.ID
			}
			trace = t.Diagnostics.Begin(id, kind, "receiver", "TCP", tcpRemoteIPv4(conn))
			trace.Mark("read", fmt.Sprintf("blocking read wait %.3fms includes idle time; NOT wire latency", float64(readDone.Sub(readStarted).Microseconds())/1000))
			trace.SocketAddresses(conn)
			trace.Mark("parsed", fmt.Sprintf("JSON parse %.3fms", float64(time.Since(readDone).Microseconds())/1000))
		}
		remoteIP := tcpRemoteIPv4(conn)
		self := t.Store.GetSelfPeer()
		msgType := strings.ToUpper(strings.TrimSpace(msg.Type))

		if msgType == "PING" || msgType == "PROBE" {
			pong, _ := json.Marshal(MessagePayload{
				Type:         "PONG",
				Status:       "OK",
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
				AdvertisedIP: self.IPAddress,
				TCPPort:      self.TCPPort,
			})
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, _ = conn.Write(append(pong, '\n'))
			go func() {
				t.RegisterTCPPeer(remoteIP, msg.DisplayName)
			}()
			continue
		}

		if msgType == "READ_RECEIPT" {
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, _ = conn.Write([]byte("{\"status\":\"OK\"}\n"))
			go func() {
				t.RegisterTCPPeer(remoteIP, msg.From)
				t.Store.MarkRead(msg.From)
			}()
			continue
		}

		if msgType == "TYPING" {
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, ackErr := conn.Write([]byte("{\"status\":\"OK\"}\n"))
			trace.Failure(ackErr)
			trace.Mark("ack_write_completed", "typing ACK preserves current behavior")
			if ackErr == nil {
				trace.Mark("ack_sent", "typing ACK")
			}
			trace.Mark("storage_not_applicable", "typing is never persisted")
			go func() {
				canonicalPeerID := t.RegisterTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.Cfg.TCPPort)
				}
				t.Store.WSHub.BroadcastTopic("/topic/typing", map[string]interface{}{
					"diagnosticId":        trace.EventID,
					"diagnosticTransport": "TCP",
					"peerId":              canonicalPeerID,
					"from":                msg.From,
					"senderIp":            remoteIP,
					"targetPeerId":        msg.To,
					"isTyping":            msg.Body == "true" || msg.Body == "1",
					"event":               "typing",
					"timestamp":           time.Now().UnixMilli(),
				})
			}()
			continue
		}

		if msgType == "CLEAR_CHAT" {
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, _ = conn.Write([]byte("{\"status\":\"OK\"}\n"))
			go func() {
				canonicalPeerID := t.RegisterTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = remoteIP
				}
				t.Store.ClearMessages(canonicalPeerID)
			}()
			continue
		}

		// Requirement 7a: Receiver sends the ACK right after parsing, BEFORE any disk write or UI push!
		_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
		_, ackErr := conn.Write([]byte("{\"status\":\"DELIVERED\"}\n"))
		trace.Failure(ackErr)
		trace.Mark("ack_write_completed", "before dedup, memory storage, disk and WebSocket")
		if ackErr == nil {
			trace.Mark("ack_sent", "before dedup, memory storage, disk and WebSocket")
		}

		// Requirement 2c: Deduplication check: ignore duplicates (keep last N IDs per peer)
		if t.Dedup.MarkSeen(msg.ID) {
			trace.Mark("duplicate_dropped", "ACK was still sent")
			log.Printf("[DEDUP] Duplicate message ignored: id=%s from=%s seq=%d", msg.ID, msg.From, msg.Seq)
			continue
		}

		// Process message asynchronously
		go func(m MessagePayload) {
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
		}(msg)
	}
}

func (t *TCPMessaging) Prewarm(targetPeerID string) {
	peer, targetAddr, err := t.ResolveTargetPeer(targetPeerID)
	if err == nil && peer != nil {
		t.Pool.Prewarm(targetPeerID, targetAddr)
	}
}

func (t *TCPMessaging) ResolveTargetPeer(targetPeerID string) (*Peer, string, error) {
	t.Store.Mu.RLock()
	peer, exists := t.Store.Peers[targetPeerID]
	if !exists {
		for _, p := range t.Store.Peers {
			if p.IPAddress == targetPeerID || p.ID == targetPeerID || p.DisplayName == targetPeerID {
				peer = p
				exists = true
				break
			}
		}
	}
	t.Store.Mu.RUnlock()

	if !exists {
		parts := strings.Split(targetPeerID, ":")
		if len(parts) == 2 {
			port, _ := strconv.Atoi(parts[1])
			if port <= 0 {
				port = t.Cfg.TCPPort
			}
			peer = &Peer{
				ID:        targetPeerID,
				IPAddress: parts[0],
				TCPPort:   port,
			}
		} else if len(parts) == 1 && net.ParseIP(targetPeerID) != nil {
			peer = &Peer{
				ID:        fmt.Sprintf("%s:%d", targetPeerID, t.Cfg.TCPPort),
				IPAddress: targetPeerID,
				TCPPort:   t.Cfg.TCPPort,
			}
		} else {
			return nil, "", fmt.Errorf("peer not found with ID: %s", targetPeerID)
		}
	}

	targetAddr := net.JoinHostPort(peer.IPAddress, strconv.Itoa(peer.TCPPort))
	return peer, targetAddr, nil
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

	// Dispatch through per-peer sequential queue
	ch := t.PeerDispatcher.GetOrCreatePeerChan(targetPeerID)
	resultCh := make(chan *SendMessageResult, 1)
	task := &OutboundTask{
		Trace:        trace,
		MsgID:        msgID,
		TargetPeerID: targetPeerID,
		Body:         body,
		MsgType:      msgType,
		TRestRecv:    tRestRecv,
		ResultCh:     resultCh,
	}

	trace.Mark("queue_wait_started", "per-peer dispatcher capacity 64")
	select {
	case ch <- task:
		trace.Mark("queued", "waiting for sequential peer worker")
		res := <-resultCh
		return res.Msg, res.Err
	case <-time.After(4 * time.Second):
		return nil, fmt.Errorf("outbound queue for peer %s is saturated", targetPeerID)
	}
}

func (t *TCPMessaging) SendOnPooledConn(pc *PooledConn, payloadBytes []byte, trace *DiagnosticTrace) (bool, error) {
	trace.Mark("connection_lock_wait", "shared with heartbeat and typing")
	pc.Mu.Lock()
	trace.Mark("connection_lock_acquired", "write + ACK use one 2500ms deadline")
	defer pc.Mu.Unlock()

	if !pc.IsAlive || pc.Conn == nil {
		return false, fmt.Errorf("connection is closed")
	}

	// Requirement 2a: 2-3 second write+ACK deadline
	deadline := time.Now().Add(2500 * time.Millisecond)
	_ = pc.Conn.SetWriteDeadline(deadline)
	_ = pc.Conn.SetReadDeadline(deadline)

	if _, err := pc.Conn.Write(payloadBytes); err != nil {
		pc.IsAlive = false
		_ = pc.Conn.Close()
		return false, err
	}

	trace.Mark("written", "pooled connection")
	ackBytes, err := pc.Reader.ReadBytes('\n')
	trace.Failure(err)
	trace.Mark("ack_wait_completed", "pooled ACK read returned")
	if err != nil || len(ackBytes) == 0 {
		pc.IsAlive = false
		_ = pc.Conn.Close()
		return false, fmt.Errorf("read ACK failed: %w", err)
	}

	trace.Mark("ack_received", "current protocol accepts any non-empty ACK line")
	pc.LastUsedAt = time.Now()
	return true, nil
}

func (t *TCPMessaging) SendTypingDirect(targetAddr string, payloadBytes []byte, msg *MessagePayload) (*MessagePayload, error) {
	trace := t.Diagnostics.TraceFor(msg)
	trace.Attempt(targetAddr, false)
	trace.Mark("dial_or_reuse_started", "typing bypasses dispatcher, shares pooled lock")
	dialStarted := time.Now()
	pc, err := t.Pool.GetOrCreate("", targetAddr)
	trace.Failure(err)
	trace.Mark("dial_or_reuse_completed", "")
	if err == nil && pc != nil {
		trace.Connection(pc, pc.CreatedAt.Before(dialStarted))
		trace.Mark("connection_lock_wait", "typing shares heartbeat/message lock")
		pc.Mu.Lock()
		trace.Mark("connection_lock_acquired", "")
		if pc.IsAlive && pc.Conn != nil {
			_ = pc.Conn.SetWriteDeadline(time.Now().Add(500 * time.Millisecond))
			_, wErr := pc.Conn.Write(payloadBytes)
			pc.Mu.Unlock()
			trace.Failure(wErr)
			trace.Mark("write_completed", "typing; ACK is NOT read by current sender")
			if wErr == nil {
				trace.Mark("written", "typing; no ACK read")
			}
			if wErr == nil {
				return msg, nil
			}
		} else {
			pc.Mu.Unlock()
		}
	}

	trace.Attempt(targetAddr, true)
	trace.Mark("typing_fallback_scheduled", "800ms dial in goroutine")
	// Fallback lightweight one-shot for typing
	go func() {
		conn, dErr := net.DialTimeout("tcp", targetAddr, 800*time.Millisecond)
		trace.Failure(dErr)
		trace.Mark("typing_fallback_dial_completed", "")
		if dErr == nil {
			defer conn.Close()
			_ = conn.SetWriteDeadline(time.Now().Add(500 * time.Millisecond))
			_, writeErr := conn.Write(payloadBytes)
			trace.Failure(writeErr)
			trace.SocketAddresses(conn)
			trace.Mark("write_completed", "typing fallback; no ACK read")
			if writeErr == nil {
				trace.Mark("written", "typing fallback")
			}
		}
	}()
	return msg, nil
}

func (t *TCPMessaging) AttemptDirectSend(msg *MessagePayload) error {
	id := msg.DiagnosticID
	if id == "" {
		id = msg.ID
	}
	trace := t.Diagnostics.Begin(id, "message", "sender", "TCP", msg.TargetPeerID)
	trace.Mark("outbox_attempt", "background retry")
	return t.AttemptDirectSendObserved(msg, trace)
}

func (t *TCPMessaging) AttemptDirectSendObserved(msg *MessagePayload, trace *DiagnosticTrace) (resultErr error) {
	defer func() { trace.Failure(resultErr) }()
	targetPeerID := msg.TargetPeerID
	if targetPeerID == "" {
		targetPeerID = msg.To
	}
	_, targetAddr, err := t.ResolveTargetPeer(targetPeerID)
	if err != nil {
		return err
	}

	payloadBytes, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	payloadBytes = append(payloadBytes, '\n')

	trace.Attempt(targetAddr, false)
	trace.Mark("dial_or_reuse_started", "pool dial timeout 2000ms")
	dialStarted := time.Now()
	// 1. Attempt send over pooled persistent connection
	pooledConn, poolErr := t.Pool.GetOrCreate(targetPeerID, targetAddr)
	trace.Failure(poolErr)
	trace.Mark("dial_or_reuse_completed", "")
	if poolErr == nil && pooledConn != nil {
		trace.Connection(pooledConn, pooledConn.CreatedAt.Before(dialStarted))
		ackReceived, sendErr := t.SendOnPooledConn(pooledConn, payloadBytes, trace)
		trace.Failure(sendErr)
		if ackReceived && sendErr == nil {
			return nil
		}
	}

	trace.Attempt(targetAddr, true)
	trace.Mark("fresh_retry_started", "remove stale connection then dial with 1500ms timeout")
	// 2. Retry on fresh connection
	t.Pool.Remove(targetAddr)
	t.Pool.RetriesPerformed.Add(1)

	freshConn, freshReader, dialErr := t.Pool.DialTCP(targetAddr, 1500*time.Millisecond)
	if dialErr != nil {
		return dialErr
	}
	trace.Mark("fresh_dial_completed", "")
	defer freshConn.Close()

	_ = freshConn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
	_ = freshConn.SetReadDeadline(time.Now().Add(2500 * time.Millisecond))

	if _, wErr := freshConn.Write(payloadBytes); wErr != nil {
		return wErr
	}

	trace.Mark("written", "fresh retry connection")
	ackBytes, rErr := freshReader.ReadBytes('\n')
	trace.Failure(rErr)
	trace.Mark("ack_wait_completed", "fresh retry ACK read returned")
	if rErr != nil || len(ackBytes) == 0 {
		return fmt.Errorf("peer at %s did not ACK", targetAddr)
	}

	trace.Mark("ack_received", "fresh retry; any non-empty line accepted")
	// Fresh retry succeeded! Adopt connection into pool
	newPooled := &PooledConn{
		PeerID:          targetPeerID,
		TargetAddr:      targetAddr,
		Conn:            freshConn,
		Reader:          freshReader,
		CreatedAt:       time.Now(),
		LastUsedAt:      time.Now(),
		LastHeartbeatAt: time.Now(),
		IsAlive:         true,
	}
	trace.Connection(newPooled, false)
	trace.Mark("fresh_connection_metadata", "local and remote socket addresses recorded")
	t.Pool.Mu.Lock()
	t.Pool.Conns[targetAddr] = newPooled
	t.Pool.Conns[targetPeerID] = newPooled
	t.Pool.Mu.Unlock()

	return nil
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

func (t *TCPMessaging) SendReadReceipt(targetPeerID, messageID string) {
	go func() {
		self := t.Store.GetSelfPeer()
		receipt := &MessagePayload{
			ID:        messageID,
			Type:      "READ_RECEIPT",
			From:      self.ID,
			To:        targetPeerID,
			Timestamp: time.Now().UnixMilli(),
		}

		t.Store.Mu.RLock()
		peer, exists := t.Store.Peers[targetPeerID]
		t.Store.Mu.RUnlock()

		targetIP := ""
		targetPort := 8889
		if exists && peer != nil {
			targetIP = peer.IPAddress
			targetPort = peer.TCPPort
		} else {
			parts := strings.Split(targetPeerID, ":")
			if len(parts) == 2 {
				targetIP = parts[0]
				if p, err := strconv.Atoi(parts[1]); err == nil && p > 0 {
					targetPort = p
				}
			}
		}

		if targetIP == "" {
			return
		}

		conn, err := net.DialTimeout("tcp", fmt.Sprintf("%s:%d", targetIP, targetPort), 2*time.Second)
		if err != nil {
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(2 * time.Second))

		data, err := json.Marshal(receipt)
		if err == nil {
			_, _ = conn.Write(append(data, '\n'))
		}
	}()
}

// -------------------------------------------------------------
// WebSocket Hub with Non-Blocking Per-Client Buffers & STOMP Support
// -------------------------------------------------------------

type WSClient struct {
	Hub        *WSHub                 `json:"-"`
	Conn       net.Conn               `json:"-"`
	Bufrw      *bufio.ReadWriter      `json:"-"`
	SendCh     chan wsDiagnosticFrame `json:"-"`
	SubsMu     sync.RWMutex           `json:"-"`
	Subs       map[string]bool        `json:"-"`
	RemoteAddr string                 `json:"-"`
	Closed     atomic.Bool            `json:"-"`
}

func (c *WSClient) WritePump() {
	ticker := time.NewTicker(10 * time.Second)
	defer func() {
		ticker.Stop()
		c.Close()
	}()

	for {
		select {
		case msg, ok := <-c.SendCh:
			if !ok {
				return
			}
			_ = c.Conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := writeWSFrame(c.Conn, msg.Data); err != nil {
				msg.Trace.Failure(err)
				return
			}
			msg.Trace.Mark("websocket_written", c.RemoteAddr)
		case <-ticker.C:
			_ = c.Conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := writeWSFrame(c.Conn, []byte("\n")); err != nil {
				return
			}
		}
	}
}

func (c *WSClient) ReadPump() {
	defer c.Close()

	for {
		frame, err := readWSFrame(c.Bufrw.Reader)
		if err != nil {
			return
		}
		if len(frame) == 0 {
			continue
		}

		raw := string(frame)
		lines := strings.Split(raw, "\n")
		cmd := strings.TrimSpace(lines[0])

		if cmd == "CONNECT" {
			reply := []byte("CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\x00")
			select {
			case c.SendCh <- wsDiagnosticFrame{Data: reply}:
			default:
			}
		} else if cmd == "SUBSCRIBE" {
			for _, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest := strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
					c.SubsMu.Lock()
					c.Subs[dest] = true
					c.SubsMu.Unlock()
					break
				}
			}
		} else if cmd == "SEND" {
			dest := ""
			bodyIndex := -1
			for i, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest = strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
				} else if strings.TrimSpace(l) == "" {
					bodyIndex = i + 2
					break
				}
			}
			if dest != "" && bodyIndex > 0 && bodyIndex < len(lines) {
				body := strings.TrimRight(strings.Join(lines[bodyIndex:], "\n"), "\x00\r\n ")
				var payload interface{}
				if err := json.Unmarshal([]byte(body), &payload); err == nil {
					c.Hub.BroadcastTopic(dest, payload)
				} else {
					c.Hub.BroadcastTopic(dest, body)
				}
			}
		} else if strings.HasPrefix(raw, "{") {
			var payload map[string]interface{}
			if err := json.Unmarshal([]byte(raw), &payload); err == nil {
				evt, _ := payload["event"].(string)
				if evt == "" {
					evt, _ = payload["type"].(string)
				}
				dest := fmt.Sprintf("/topic/%s", evt)
				if evt == "" {
					dest = "/topic/events"
				}
				c.Hub.BroadcastTopic(dest, payload)
			}
		}
	}
}

func (c *WSClient) Close() {
	if c.Closed.CompareAndSwap(false, true) {
		select {
		case c.Hub.Unregister <- c:
		default:
		}
		close(c.SendCh)
		_ = c.Conn.Close()
	}
}

type WSHub struct {
	Diagnostics *DiagnosticLog     `json:"-"`
	Mu          sync.RWMutex       `json:"-"`
	Clients     map[*WSClient]bool `json:"-"`
	Register    chan *WSClient     `json:"-"`
	Unregister  chan *WSClient     `json:"-"`
	BroadcastCh chan topicMsg      `json:"-"`
}

type topicMsg struct {
	Destination string      `json:"-"`
	Payload     interface{} `json:"-"`
}

func newWSHub() *WSHub {
	h := &WSHub{
		Clients:     make(map[*WSClient]bool),
		Register:    make(chan *WSClient, 64),
		Unregister:  make(chan *WSClient, 64),
		BroadcastCh: make(chan topicMsg, 512),
	}
	go h.Run()
	return h
}

func (h *WSHub) Run() {
	for {
		select {
		case client := <-h.Register:
			h.Mu.Lock()
			h.Clients[client] = true
			h.Mu.Unlock()

		case client := <-h.Unregister:
			h.Mu.Lock()
			delete(h.Clients, client)
			h.Mu.Unlock()

		case msg := <-h.BroadcastCh:
			var trace *DiagnosticTrace
			if h.Diagnostics != nil {
				trace = h.Diagnostics.TraceFor(msg.Payload)
			}
			trace.Mark("websocket_hub_dequeued", msg.Destination)
			jsonBytes, err := json.Marshal(msg.Payload)
			if err != nil {
				continue
			}
			stompFrame := []byte(fmt.Sprintf("MESSAGE\ndestination:%s\n\n%s\x00", msg.Destination, string(jsonBytes)))

			h.Mu.RLock()
			for client := range h.Clients {
				client.SubsMu.RLock()
				isSub := client.Subs[msg.Destination] || len(client.Subs) == 0
				client.SubsMu.RUnlock()

				if isSub {
					select {
					case client.SendCh <- wsDiagnosticFrame{Data: stompFrame, Trace: trace}:
						trace.Mark("websocket_client_queued", client.RemoteAddr)
					default:
						log.Printf("[WSHub] Dropping slow client %s: buffer full", client.RemoteAddr)
						go client.Close()
					}
				}
			}
			h.Mu.RUnlock()
		}
	}
}

func (h *WSHub) BroadcastTopic(dest string, payload interface{}) {
	var trace *DiagnosticTrace
	if h.Diagnostics != nil {
		trace = h.Diagnostics.TraceFor(payload)
	}
	trace.Mark("websocket_enqueue_attempt", dest)
	select {
	case h.BroadcastCh <- topicMsg{Destination: dest, Payload: payload}:
		trace.Mark("websocket_enqueued", dest)
	default:
		trace.Mark("websocket_dropped", "hub buffer 512 full")
	}
}

func (h *WSHub) GetConnectedClientsCount() int {
	h.Mu.RLock()
	defer h.Mu.RUnlock()
	return len(h.Clients)
}

// Minimal RFC 6455 WebSocket Handshake & Frame Writer
func (h *WSHub) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	if strings.ToLower(r.Header.Get("Upgrade")) != "websocket" {
		http.Error(w, "Not a websocket handshake", http.StatusBadRequest)
		return
	}

	key := r.Header.Get("Sec-WebSocket-Key")
	if key == "" {
		http.Error(w, "Missing Sec-WebSocket-Key", http.StatusBadRequest)
		return
	}

	hVal := sha1.New()
	hVal.Write([]byte(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"))
	acceptKey := base64.StdEncoding.EncodeToString(hVal.Sum(nil))

	hijacker, ok := w.(http.Hijacker)
	if !ok {
		http.Error(w, "Hijacking not supported", http.StatusInternalServerError)
		return
	}

	conn, bufrw, err := hijacker.Hijack()
	if err != nil {
		return
	}

	resp := fmt.Sprintf("HTTP/1.1 101 Switching Protocols\r\n"+
		"Upgrade: websocket\r\n"+
		"Connection: Upgrade\r\n"+
		"Sec-WebSocket-Accept: %s\r\n\r\n", acceptKey)
	_, _ = bufrw.WriteString(resp)
	_ = bufrw.Flush()

	client := &WSClient{
		Hub:        h,
		Conn:       conn,
		Bufrw:      bufrw,
		SendCh:     make(chan wsDiagnosticFrame, 256),
		Subs:       make(map[string]bool),
		RemoteAddr: conn.RemoteAddr().String(),
	}

	h.Register <- client

	go client.WritePump()
	go client.ReadPump()
}

func writeWSFrame(w io.Writer, payload []byte) error {
	length := len(payload)
	var header []byte
	header = append(header, 0x81) // FIN + text frame

	if length <= 125 {
		header = append(header, byte(length))
	} else if length <= 65535 {
		header = append(header, 126, byte(length>>8), byte(length&0xFF))
	} else {
		header = append(header, 127)
		for i := 7; i >= 0; i-- {
			header = append(header, byte((length>>(i*8))&0xFF))
		}
	}

	_, err := w.Write(append(header, payload...))
	return err
}

func readWSFrame(r *bufio.Reader) ([]byte, error) {
	b0, err := r.ReadByte()
	if err != nil {
		return nil, err
	}
	opcode := b0 & 0x0F
	if opcode == 0x8 { // Connection close
		return nil, io.EOF
	}

	b1, err := r.ReadByte()
	if err != nil {
		return nil, err
	}
	isMasked := (b1 & 0x80) != 0
	length := int(b1 & 0x7F)

	if length == 126 {
		var l uint16
		b := make([]byte, 2)
		if _, err := io.ReadFull(r, b); err != nil {
			return nil, err
		}
		l = (uint16(b[0]) << 8) | uint16(b[1])
		length = int(l)
	} else if length == 127 {
		b := make([]byte, 8)
		if _, err := io.ReadFull(r, b); err != nil {
			return nil, err
		}
		length = int(b[7])
	}

	var mask []byte
	if isMasked {
		mask = make([]byte, 4)
		if _, err := io.ReadFull(r, mask); err != nil {
			return nil, err
		}
	}

	payload := make([]byte, length)
	if _, err := io.ReadFull(r, payload); err != nil {
		return nil, err
	}

	if isMasked {
		for i := 0; i < length; i++ {
			payload[i] ^= mask[i%4]
		}
	}
	return payload, nil
}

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
