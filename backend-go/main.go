package main

import (
	"bufio"
	"crypto/rand"
	"crypto/sha1"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"syscall"
	"time"
)

// Config holds runtime configuration
type Config struct {
	HTTPPort          int
	DiscoveryPort     int
	TCPPort           int
	BroadcastInterval time.Duration
	SweepInterval     time.Duration
	PeerTimeout       time.Duration
	DataDir           string
}

// Peer represents a discovered LAN node
type Peer struct {
	ID               string `json:"id"`
	DisplayName      string `json:"displayName"`
	IPAddress        string `json:"ipAddress"`
	TCPPort          int    `json:"tcpPort"`
	Status           string `json:"status"` // ONLINE, OFFLINE
	LastSeenEpochMs  int64  `json:"lastSeenEpochMs"`
	Hostname         string `json:"hostname,omitempty"`
	AutoDetectedIP   string `json:"autoDetectedIp,omitempty"`
	ManualIPOverride string `json:"manualIpOverride,omitempty"`
}

// MessagePayload represents a 1-to-1 message or receipt
type MessagePayload struct {
	ID           string `json:"id"`
	Type         string `json:"type"` // text, READ_RECEIPT
	From         string `json:"from"`
	SenderPeerID string `json:"senderPeerId,omitempty"`
	To           string `json:"to"`
	Body         string `json:"body"`
	Timestamp    int64  `json:"timestamp"`
	Outgoing     bool   `json:"outgoing"`
	Status       string `json:"status"` // SENDING, SENT, DELIVERED, READ, FAILED
	ErrorMessage string `json:"errorMessage,omitempty"`
	Transport    string `json:"transport,omitempty"` // TCP or UDP
	AdvertisedIP string `json:"advertisedIp,omitempty"`
	DisplayName  string `json:"displayName,omitempty"`
	TCPPort      int    `json:"tcpPort,omitempty"`
}

// PresencePacket represents a UDP discovery broadcast packet or direct datagram
type PresencePacket struct {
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

// SendMessageRequest is incoming REST payload for sending messages
type SendMessageRequest struct {
	TargetPeerID string `json:"targetPeerId"`
	Body         string `json:"body"`
	Type         string `json:"type"`
}

// Profile represents local station profile
type Profile struct {
	DisplayName      string `json:"displayName"`
	Hostname         string `json:"hostname"`
	IPAddress        string `json:"ipAddress"`
	TCPPort          int    `json:"tcpPort"`
	AutoDetectedIP   string `json:"autoDetectedIp"`
	ManualIPOverride string `json:"manualIpOverride"`
}

// Store holds peers and messages with thread safety and file persistence
type Store struct {
	mu          sync.RWMutex
	peers       map[string]*Peer
	messages    map[string][]*MessagePayload // targetPeerID -> messages
	profile     Profile
	instanceID  string
	dataFile    string
	wsHub       *WSHub
	udpService  *UDPDiscovery
}

func newStore(dataDir string, wsHub *WSHub) *Store {
	_ = os.MkdirAll(dataDir, 0755)
	dataFile := filepath.Join(dataDir, "messengerdb.json")

	hostname, _ := os.Hostname()
	if hostname == "" {
		hostname = "DESKTOP-LAN"
	}

	randBytes := make([]byte, 8)
	_, _ = rand.Read(randBytes)
	instID := hex.EncodeToString(randBytes)

	s := &Store{
		peers:      make(map[string]*Peer),
		messages:   make(map[string][]*MessagePayload),
		instanceID: instID,
		dataFile:   dataFile,
		wsHub:      wsHub,
		profile: Profile{
			DisplayName:      hostname,
			Hostname:         hostname,
			IPAddress:        "127.0.0.1",
			TCPPort:          8889,
			AutoDetectedIP:   "127.0.0.1",
			ManualIPOverride: "",
		},
	}
	s.loadFromDisk()
	return s
}

func (s *Store) loadFromDisk() {
	data, err := os.ReadFile(s.dataFile)
	if err != nil {
		return
	}
	var dump struct {
		Profile  Profile                      `json:"profile"`
		Peers    map[string]*Peer             `json:"peers"`
		Messages map[string][]*MessagePayload `json:"messages"`
	}
	if err := json.Unmarshal(data, &dump); err == nil {
		if dump.Profile.DisplayName != "" {
			s.profile.DisplayName = dump.Profile.DisplayName
		}
		if dump.Profile.ManualIPOverride != "" {
			s.profile.ManualIPOverride = dump.Profile.ManualIPOverride
		}
		if dump.Peers != nil {
			s.peers = dump.Peers
		}
		if dump.Messages != nil {
			s.messages = dump.Messages
		}
	}
}

func (s *Store) saveToDisk() {
	s.mu.RLock()
	dump := struct {
		Profile  Profile                      `json:"profile"`
		Peers    map[string]*Peer             `json:"peers"`
		Messages map[string][]*MessagePayload `json:"messages"`
	}{
		Profile:  s.profile,
		Peers:    s.peers,
		Messages: s.messages,
	}
	data, err := json.MarshalIndent(dump, "", "  ")
	s.mu.RUnlock()

	if err == nil {
		_ = os.WriteFile(s.dataFile, data, 0644)
	}
}

func (s *Store) activeIPLocked() string {
	if s.profile.ManualIPOverride != "" {
		return s.profile.ManualIPOverride
	}
	if s.profile.AutoDetectedIP != "" && s.profile.AutoDetectedIP != "127.0.0.1" {
		return s.profile.AutoDetectedIP
	}
	return s.profile.IPAddress
}

func (s *Store) getActiveIP() string {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.activeIPLocked()
}

func (s *Store) updateActiveIP(ip string) {
	s.mu.Lock()
	s.profile.AutoDetectedIP = ip
	if s.profile.ManualIPOverride == "" {
		s.profile.IPAddress = ip
	}
	s.mu.Unlock()
	s.wsHub.broadcastTopic("/topic/profile", s.getSelfPeer())
}

func (s *Store) getSelfPeer() *Peer {
	s.mu.RLock()
	defer s.mu.RUnlock()
	activeIP := s.activeIPLocked()
	return &Peer{
		ID:               fmt.Sprintf("%s:%d", activeIP, s.profile.TCPPort),
		DisplayName:      s.profile.DisplayName,
		IPAddress:        activeIP,
		TCPPort:          s.profile.TCPPort,
		Status:           "ONLINE",
		LastSeenEpochMs:  time.Now().UnixMilli(),
		Hostname:         s.profile.Hostname,
		AutoDetectedIP:   s.profile.AutoDetectedIP,
		ManualIPOverride: s.profile.ManualIPOverride,
	}
}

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

func (s *Store) isSelfPeerLocked(ip string, port int, localIPs map[string]struct{}) bool {
	if port != 0 && port != s.profile.TCPPort {
		return false
	}
	ip = strings.TrimSpace(ip)
	if ip == "" {
		return false
	}
	if _, ok := localIPs[ip]; ok {
		return true
	}
	activeIP := s.activeIPLocked()
	if strings.EqualFold(ip, activeIP) || strings.EqualFold(ip, s.profile.AutoDetectedIP) {
		return true
	}
	return false
}

func (s *Store) isSelfPeer(ip string, port int) bool {
	locals := collectLocalIPv4()
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.isSelfPeerLocked(ip, port, locals)
}

func (s *Store) upsertPeer(p *Peer) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	existing, exists := s.peers[p.ID]
	isNew := !exists || existing.Status != "ONLINE"

	s.peers[p.ID] = p
	return isNew
}

func (s *Store) getOnlinePeers() []*Peer {
	locals := collectLocalIPv4()
	s.mu.RLock()
	defer s.mu.RUnlock()

	result := make([]*Peer, 0)
	for _, p := range s.peers {
		if p.Status == "ONLINE" && !s.isSelfPeerLocked(p.IPAddress, p.TCPPort, locals) {
			result = append(result, p)
		}
	}
	return result
}

func (s *Store) getAllPeers() []*Peer {
	locals := collectLocalIPv4()
	s.mu.RLock()
	defer s.mu.RUnlock()

	result := make([]*Peer, 0)
	for _, p := range s.peers {
		if !s.isSelfPeerLocked(p.IPAddress, p.TCPPort, locals) {
			result = append(result, p)
		}
	}
	return result
}

func (s *Store) pruneStalePeers(timeout time.Duration) {
	s.mu.Lock()
	now := time.Now().UnixMilli()
	cutoff := now - timeout.Milliseconds()
	changed := false

	for _, p := range s.peers {
		if p.Status == "ONLINE" && p.LastSeenEpochMs < cutoff {
			p.Status = "OFFLINE"
			changed = true
		}
	}
	s.mu.Unlock()

	if changed {
		s.wsHub.broadcastTopic("/topic/peers", s.getAllPeers())
	}
}

func (s *Store) addMessage(targetPeerID string, msg *MessagePayload) {
	s.mu.Lock()
	s.messages[targetPeerID] = append(s.messages[targetPeerID], msg)
	s.mu.Unlock()
	// Asynchronous persistence avoids blocking HTTP/TCP message delivery pipelines
	go s.saveToDisk()
	s.wsHub.broadcastTopic("/topic/messages", msg)
}

func (s *Store) getMessages(peerID string) []*MessagePayload {
	s.mu.RLock()
	defer s.mu.RUnlock()
	msgs := s.messages[peerID]
	if len(msgs) > 0 {
		return msgs
	}
	cleanPeerIP := strings.Split(peerID, ":")[0]
	for k, list := range s.messages {
		if strings.Split(k, ":")[0] == cleanPeerIP || k == peerID {
			return list
		}
	}
	return []*MessagePayload{}
}

func (s *Store) markRead(peerID string) {
	s.mu.Lock()
	msgs := s.messages[peerID]
	changed := false
	for _, m := range msgs {
		if !m.Outgoing && m.Status != "READ" {
			m.Status = "READ"
			changed = true
		}
	}
	s.mu.Unlock()
	if changed {
		s.saveToDisk()
	}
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
		ip       string
		priority int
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

			candidates = append(candidates, candidate{ip: ipStr, priority: priority})
		}
	}

	if len(candidates) > 0 {
		best := candidates[0]
		for _, c := range candidates[1:] {
			if c.priority < best.priority {
				best = c
			}
		}
		return best.ip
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
// UDP Discovery Service (Broadcast + Subnet Sweep + Handshake)
// -------------------------------------------------------------

type UDPDiscovery struct {
	cfg           Config
	store         *Store
	conn          *net.UDPConn
	isSweeping    atomic.Bool
	appearOffline atomic.Bool
	lastSent      atomic.Int64
	lastReceived  atomic.Int64
	stopChan      chan struct{}
}

func newUDPDiscovery(cfg Config, store *Store) *UDPDiscovery {
	return &UDPDiscovery{
		cfg:      cfg,
		store:    store,
		stopChan: make(chan struct{}),
	}
}

func (u *UDPDiscovery) SetAppearOffline(val bool) {
	u.appearOffline.Store(val)
	if val {
		u.broadcastPresence("LEAVING")
		log.Println("[DiscoveryService] Appear Offline enabled. Presence broadcasts paused.")
	} else {
		u.broadcastPresence("ONLINE")
		log.Println("[DiscoveryService] Appear Offline disabled. Presence broadcasts resumed.")
	}
}

func (u *UDPDiscovery) IsAppearOffline() bool {
	return u.appearOffline.Load()
}

func (u *UDPDiscovery) Start() error {
	addr := &net.UDPAddr{IP: net.IPv4zero, Port: u.cfg.DiscoveryPort}
	conn, err := net.ListenUDP("udp4", addr)
	if err != nil {
		return fmt.Errorf("failed to bind UDP discovery port %d: %w", u.cfg.DiscoveryPort, err)
	}
	u.conn = conn
	log.Printf("[DiscoveryService] UDP DatagramSocket bound on 0.0.0.0:%d", u.cfg.DiscoveryPort)

	// Launch listener goroutine
	go u.listenLoop()

	// Launch periodic broadcast
	go func() {
		ticker := time.NewTicker(u.cfg.BroadcastInterval)
		defer ticker.Stop()
		u.broadcastPresence("ONLINE")

		for {
			select {
			case <-u.stopChan:
				return
			case <-ticker.C:
				u.broadcastPresence("ONLINE")
			}
		}
	}()

	// Launch periodic subnet sweep (bridges Wi-Fi <-> Ethernet, penetrates client isolation)
	go func() {
		time.Sleep(1 * time.Second)
		u.triggerSubnetSweep()

		ticker := time.NewTicker(u.cfg.SweepInterval)
		defer ticker.Stop()
		for {
			select {
			case <-u.stopChan:
				return
			case <-ticker.C:
				u.triggerSubnetSweep()
			}
		}
	}()

	// Launch periodic stale peer pruning
	go func() {
		ticker := time.NewTicker(u.cfg.PeerTimeout / 2)
		defer ticker.Stop()
		for {
			select {
			case <-u.stopChan:
				return
			case <-ticker.C:
				u.store.pruneStalePeers(u.cfg.PeerTimeout)
			}
		}
	}()

	return nil
}

func (u *UDPDiscovery) Stop() {
	close(u.stopChan)
	u.broadcastPresence("LEAVING")
	if u.conn != nil {
		_ = u.conn.Close()
	}
}

func (u *UDPDiscovery) listenLoop() {
	buf := make([]byte, 4096)
	for {
		n, remoteAddr, err := u.conn.ReadFromUDP(buf)
		if err != nil {
			select {
			case <-u.stopChan:
				return
			default:
				time.Sleep(100 * time.Millisecond)
				continue
			}
		}

		senderIP := remoteAddr.IP.String()
		u.handleIncomingPacket(buf[:n], senderIP)
	}
}

func (u *UDPDiscovery) handleIncomingPacket(data []byte, senderIP string) {
	var packet PresencePacket
	if err := json.Unmarshal(data, &packet); err != nil {
		return
	}

	u.lastReceived.Store(time.Now().UnixMilli())

	peerIP := packet.AdvertisedIP
	if peerIP == "" || peerIP == "127.0.0.1" || peerIP == "localhost" || peerIP == "0.0.0.0" {
		peerIP = senderIP
	}

	// Ignore broadcasts originating from self
	if packet.ID == u.store.instanceID || u.store.isSelfPeer(peerIP, packet.TCPPort) || u.store.isSelfPeer(senderIP, packet.TCPPort) {
		return
	}

	peerID := fmt.Sprintf("%s:%d", peerIP, packet.TCPPort)

	if packet.Type == "TYPING" {
		isTyping := packet.Body == "true" || packet.Body == "1"
		u.store.wsHub.broadcastTopic("/topic/typing", map[string]interface{}{
			"peerId":       peerID,
			"from":         packet.DisplayName,
			"senderIp":     peerIP,
			"targetPeerId": packet.TargetPeerID,
			"isTyping":     isTyping,
			"event":        "typing",
			"timestamp":    time.Now().UnixMilli(),
		})
		return
	}

	if packet.Type == "LEAVING" || packet.Status == "OFFLINE" {
		u.store.mu.Lock()
		if p, ok := u.store.peers[peerID]; ok {
			p.Status = "OFFLINE"
			p.LastSeenEpochMs = time.Now().UnixMilli()
		}
		u.store.mu.Unlock()
		u.store.wsHub.broadcastTopic("/topic/peers", u.store.getAllPeers())
		return
	}

	peer := &Peer{
		ID:              peerID,
		DisplayName:     packet.DisplayName,
		IPAddress:       peerIP,
		TCPPort:         packet.TCPPort,
		Status:          "ONLINE",
		LastSeenEpochMs: time.Now().UnixMilli(),
		Hostname:        packet.Hostname,
	}

	// Handshake first so a late-joining peer is advertised even if the UI broadcast stalls.
	if packet.Type != "PONG" && !u.appearOffline.Load() {
		u.sendDirectPresence(peerIP, "PONG")
	}

	isNew := u.store.upsertPeer(peer)
	if isNew {
		log.Printf("[DiscoveryService] Discovered online peer: '%s' (%s:%d)", peer.DisplayName, peer.IPAddress, peer.TCPPort)
	}
	u.store.wsHub.broadcastTopic("/topic/peers", u.store.getAllPeers())
}

func (u *UDPDiscovery) broadcastPresence(packetType string) {
	if u.conn == nil {
		return
	}
	if packetType == "ONLINE" && u.appearOffline.Load() {
		return
	}
	self := u.store.getSelfPeer()
	packet := PresencePacket{
		ID:           u.store.instanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         packetType,
	}

	bytes, err := json.Marshal(packet)
	if err != nil {
		return
	}

	u.lastSent.Store(time.Now().UnixMilli())

	// 1. General IPv4 broadcast
	bcastAddr := &net.UDPAddr{IP: net.IPv4bcast, Port: u.cfg.DiscoveryPort}
	_, _ = u.conn.WriteToUDP(bytes, bcastAddr)

	// 2. Interface broadcasts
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
					_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: bcast, Port: u.cfg.DiscoveryPort})
				}
			}
		}
	}
}

func (u *UDPDiscovery) sendDirectPresence(ip string, packetType string) {
	if u.conn == nil || ip == "" {
		return
	}
	parsed := net.ParseIP(strings.TrimSpace(ip))
	if parsed == nil {
		return
	}

	self := u.store.getSelfPeer()
	packet := PresencePacket{
		ID:           u.store.instanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         packetType,
	}
	bytes, _ := json.Marshal(packet)
	u.lastSent.Store(time.Now().UnixMilli())
	_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.cfg.DiscoveryPort})
}

func (u *UDPDiscovery) sendDirectTyping(targetIP string, isTyping bool, targetPeerID string) {
	if u.conn == nil || targetIP == "" {
		return
	}
	parsed := net.ParseIP(strings.TrimSpace(targetIP))
	if parsed == nil {
		return
	}
	self := u.store.getSelfPeer()
	isTypingStr := "false"
	if isTyping {
		isTypingStr = "true"
	}
	packet := PresencePacket{
		ID:           u.store.instanceID,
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
	_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.cfg.DiscoveryPort})
}

func (u *UDPDiscovery) triggerSubnetSweep() {
	if u.conn == nil || u.appearOffline.Load() || !u.isSweeping.CompareAndSwap(false, true) {
		return
	}
	defer u.isSweeping.Store(false)

	activeIP := u.store.getActiveIP()
	if activeIP == "" || strings.HasPrefix(activeIP, "127.") {
		return
	}
	parsed := net.ParseIP(activeIP).To4()
	if parsed == nil {
		return
	}

	self := u.store.getSelfPeer()
	packet := PresencePacket{
		ID:           u.store.instanceID,
		DisplayName:  self.DisplayName,
		TCPPort:      self.TCPPort,
		Status:       "ONLINE",
		Hostname:     self.Hostname,
		AdvertisedIP: self.IPAddress,
		Type:         "PING",
	}
	bytes, _ := json.Marshal(packet)

	// Sweep the /24 subnet (1..254) with 0-DNS getByAddress
	selfHost := int(parsed[3])
	for host := 1; host <= 254; host++ {
		if host == selfHost {
			continue
		}
		targetIP := net.IPv4(parsed[0], parsed[1], parsed[2], byte(host))
		_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: targetIP, Port: u.cfg.DiscoveryPort})

		if host > 40 && host%25 == 0 {
			time.Sleep(3 * time.Millisecond)
		}
	}

	// Active TCP 8889 sweep: Mobile hotspots often drop UDP broadcast/multicast packets.
	// Send a PING JSON frame so the remote side can register us (bidirectional) and ACK.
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
				ok, name := tcpPingPeer(ip, u.cfg.TCPPort, 250*time.Millisecond, self, u.store.instanceID)
				if !ok {
					return
				}
				display := name
				if display == "" {
					display = fmt.Sprintf("Peer (%s)", ip)
				}
				peerKey := fmt.Sprintf("%s:%d", ip, u.cfg.TCPPort)
				u.store.mu.Lock()
				if existing, ok := u.store.peers[peerKey]; ok {
					existing.Status = "ONLINE"
					existing.LastSeenEpochMs = time.Now().UnixMilli()
					if name != "" {
						existing.DisplayName = name
					}
				} else {
					u.store.peers[peerKey] = &Peer{
						ID:              peerKey,
						DisplayName:     display,
						IPAddress:       ip,
						TCPPort:         u.cfg.TCPPort,
						Status:          "ONLINE",
						LastSeenEpochMs: time.Now().UnixMilli(),
					}
				}
				u.store.mu.Unlock()
				u.store.wsHub.broadcastTopic("/topic/peers", u.store.getAllPeers())
				u.sendDirectPresence(ip, "ONLINE")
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
// TCP Messaging Service (P2P Sockets with strict timeouts)
// -------------------------------------------------------------

type TCPMessaging struct {
	cfg      Config
	store    *Store
	listener net.Listener
	stopChan chan struct{}
}

func newTCPMessaging(cfg Config, store *Store) *TCPMessaging {
	return &TCPMessaging{
		cfg:      cfg,
		store:    store,
		stopChan: make(chan struct{}),
	}
}

func (t *TCPMessaging) Start() error {
	l, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", t.cfg.TCPPort))
	if err != nil {
		return fmt.Errorf("failed to bind TCP port %d: %w", t.cfg.TCPPort, err)
	}
	t.listener = l
	log.Printf("[MessagingService] TCP ServerSocket bound on 0.0.0.0:%d", t.cfg.TCPPort)

	go t.acceptLoop()
	return nil
}

func (t *TCPMessaging) Stop() {
	close(t.stopChan)
	if t.listener != nil {
		_ = t.listener.Close()
	}
}

func (t *TCPMessaging) acceptLoop() {
	for {
		conn, err := t.listener.Accept()
		if err != nil {
			select {
			case <-t.stopChan:
				return
			default:
				time.Sleep(50 * time.Millisecond)
				continue
			}
		}
		go t.handleIncomingConnection(conn)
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

func (t *TCPMessaging) registerTCPPeer(remoteIP, displayName string) string {
	if remoteIP == "" || t.store.isSelfPeer(remoteIP, t.cfg.TCPPort) {
		return ""
	}
	canonicalPeerID := fmt.Sprintf("%s:%d", remoteIP, t.cfg.TCPPort)
	if displayName == "" {
		displayName = fmt.Sprintf("Peer (%s)", remoteIP)
	}
	t.store.mu.Lock()
	if p, ok := t.store.peers[canonicalPeerID]; ok {
		p.Status = "ONLINE"
		p.LastSeenEpochMs = time.Now().UnixMilli()
		if displayName != "" && !strings.HasPrefix(displayName, "Peer (") {
			p.DisplayName = displayName
		}
	} else {
		t.store.peers[canonicalPeerID] = &Peer{
			ID:              canonicalPeerID,
			DisplayName:     displayName,
			IPAddress:       remoteIP,
			TCPPort:         t.cfg.TCPPort,
			Status:          "ONLINE",
			LastSeenEpochMs: time.Now().UnixMilli(),
		}
	}
	t.store.mu.Unlock()
	return canonicalPeerID
}

func (t *TCPMessaging) handleIncomingConnection(conn net.Conn) {
	defer conn.Close()
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
	}
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))

	reader := bufio.NewReader(conn)
	line, err := reader.ReadBytes('\n')
	if err != nil && len(line) == 0 {
		return
	}

	var msg MessagePayload
	if err := json.Unmarshal(line, &msg); err != nil {
		return
	}

	remoteIP := tcpRemoteIPv4(conn)
	self := t.store.getSelfPeer()
	msgType := strings.ToUpper(strings.TrimSpace(msg.Type))

	if msgType == "PING" || msgType == "PROBE" {
		disp := msg.DisplayName
		if disp == "" {
			disp = msg.From
		}
		pong, _ := json.Marshal(MessagePayload{
			Type:         "PONG",
			Status:       "OK",
			From:         self.DisplayName,
			DisplayName:  self.DisplayName,
			SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
			AdvertisedIP: self.IPAddress,
			TCPPort:      self.TCPPort,
		})
		_, _ = conn.Write(append(pong, '\n'))
		t.registerTCPPeer(remoteIP, disp)
		t.store.wsHub.broadcastTopic("/topic/peers", t.store.getAllPeers())
		return
	}

	if msg.Type == "READ_RECEIPT" {
		_, _ = conn.Write([]byte("{\"status\":\"OK\"}\n"))
		t.store.markRead(msg.From)
		return
	}

	canonicalPeerID := t.registerTCPPeer(remoteIP, msg.From)
	if canonicalPeerID == "" {
		canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.cfg.TCPPort)
	}

	if msg.Type == "TYPING" {
		_, _ = conn.Write([]byte("{\"status\":\"OK\"}\n"))
		t.store.wsHub.broadcastTopic("/topic/typing", map[string]interface{}{
			"peerId":       canonicalPeerID,
			"from":         msg.From,
			"senderIp":     remoteIP,
			"targetPeerId": msg.To,
			"isTyping":     msg.Body == "true" || msg.Body == "1",
			"event":        "typing",
			"timestamp":    time.Now().UnixMilli(),
		})
		return
	}

	// ACK immediately so the sender is never blocked on local store locks.
	_, _ = conn.Write([]byte("{\"status\":\"DELIVERED\"}\n"))

	msg.Outgoing = false
	msg.Status = "DELIVERED"
	if msg.ID == "" {
		msg.ID = fmt.Sprintf("msg-%d", time.Now().UnixNano())
	}
	if msg.Timestamp == 0 {
		msg.Timestamp = time.Now().UnixMilli()
	}

	msg.SenderPeerID = canonicalPeerID
	msg.To = fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)

	t.store.addMessage(canonicalPeerID, &msg)
	t.store.wsHub.broadcastTopic("/topic/peers", t.store.getAllPeers())
}

func (t *TCPMessaging) SendMessage(targetPeerID, body, msgType string) (*MessagePayload, error) {
	t.store.mu.RLock()
	peer, exists := t.store.peers[targetPeerID]
	if !exists {
		for _, p := range t.store.peers {
			if p.IPAddress == targetPeerID || p.ID == targetPeerID || p.DisplayName == targetPeerID {
				peer = p
				exists = true
				break
			}
		}
	}
	t.store.mu.RUnlock()

	if !exists {
		// Attempt parsing targetPeerID as ip:port or pure IP
		parts := strings.Split(targetPeerID, ":")
		if len(parts) == 2 {
			port, _ := strconv.Atoi(parts[1])
			if port <= 0 {
				port = t.cfg.TCPPort
			}
			peer = &Peer{
				ID:        targetPeerID,
				IPAddress: parts[0],
				TCPPort:   port,
			}
		} else if len(parts) == 1 && net.ParseIP(targetPeerID) != nil {
			peer = &Peer{
				ID:        fmt.Sprintf("%s:%d", targetPeerID, t.cfg.TCPPort),
				IPAddress: targetPeerID,
				TCPPort:   t.cfg.TCPPort,
			}
		} else {
			return nil, fmt.Errorf("peer not found with ID: %s", targetPeerID)
		}
	}

	self := t.store.getSelfPeer()
	selfPeerID := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	msg := &MessagePayload{
		ID:           fmt.Sprintf("msg-%d", time.Now().UnixNano()),
		Type:         msgType,
		From:         self.DisplayName,
		SenderPeerID: selfPeerID,
		To:           targetPeerID,
		Body:         body,
		Timestamp:    time.Now().UnixMilli(),
		Outgoing:     true,
		Status:       "SENT",
	}

	targetAddr := net.JoinHostPort(peer.IPAddress, strconv.Itoa(peer.TCPPort))
	dialTimeout := 3 * time.Second
	if msgType == "TYPING" || msgType == "PING" {
		dialTimeout = 1200 * time.Millisecond
	}
	conn, err := net.DialTimeout("tcp", targetAddr, dialTimeout)
	if err != nil {
		msg.Status = "FAILED"
		msg.ErrorMessage = fmt.Sprintf("TCP dial to %s failed: %v", targetAddr, err)
		if msgType != "TYPING" && msgType != "PING" {
			t.store.addMessage(targetPeerID, msg)
		}
		return msg, fmt.Errorf("failed to reach peer at %s: %w", targetAddr, err)
	}
	defer conn.Close()

	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
	}

	_ = conn.SetDeadline(time.Now().Add(dialTimeout))
	payloadBytes, _ := json.Marshal(msg)
	payloadBytes = append(payloadBytes, '\n')
	if _, err := conn.Write(payloadBytes); err != nil {
		msg.Status = "FAILED"
		msg.ErrorMessage = fmt.Sprintf("TCP write to %s failed: %v", targetAddr, err)
		if msgType != "TYPING" && msgType != "PING" {
			t.store.addMessage(targetPeerID, msg)
		}
		return msg, err
	}

	if msgType == "TYPING" {
		return msg, nil
	}

	ackBytes, ackErr := bufio.NewReader(conn).ReadBytes('\n')
	if len(ackBytes) > 0 {
		msg.Status = "DELIVERED"
	} else if ackErr != nil {
		msg.Status = "FAILED"
		msg.ErrorMessage = fmt.Sprintf("No ACK from %s: %v", targetAddr, ackErr)
		if msgType != "TYPING" && msgType != "PING" {
			t.store.addMessage(targetPeerID, msg)
		}
		return msg, fmt.Errorf("peer at %s accepted TCP but did not ACK the message: %w", targetAddr, ackErr)
	}

	if msgType != "TYPING" && msgType != "PING" {
		t.store.addMessage(targetPeerID, msg)
	}
	return msg, nil
}

func (t *TCPMessaging) SendReadReceipt(targetPeerID, messageID string) {
	go func() {
		self := t.store.getSelfPeer()
		receipt := &MessagePayload{
			ID:        messageID,
			Type:      "READ_RECEIPT",
			From:      self.ID,
			To:        targetPeerID,
			Timestamp: time.Now().UnixMilli(),
		}

		t.store.mu.RLock()
		peer, exists := t.store.peers[targetPeerID]
		t.store.mu.RUnlock()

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
// WebSocket Hub with STOMP Framing Support
// -------------------------------------------------------------

type WSHub struct {
	mu          sync.Mutex
	clients     map[net.Conn]map[string]bool // conn -> set of subscribed destinations
	broadcastCh chan topicMsg
}

type topicMsg struct {
	destination string
	payload     interface{}
}

func newWSHub() *WSHub {
	h := &WSHub{
		clients:     make(map[net.Conn]map[string]bool),
		broadcastCh: make(chan topicMsg, 100),
	}
	go h.run()
	return h
}

func (h *WSHub) run() {
	for msg := range h.broadcastCh {
		jsonBytes, err := json.Marshal(msg.payload)
		if err != nil {
			continue
		}
		// STOMP MESSAGE frame
		stompFrame := fmt.Sprintf("MESSAGE\ndestination:%s\n\n%s\x00", msg.destination, string(jsonBytes))

		h.mu.Lock()
		for conn, subs := range h.clients {
			if subs[msg.destination] || len(subs) == 0 {
				_ = writeWSFrame(conn, []byte(stompFrame))
			}
		}
		h.mu.Unlock()
	}
}

func (h *WSHub) broadcastTopic(dest string, payload interface{}) {
	select {
	case h.broadcastCh <- topicMsg{destination: dest, payload: payload}:
	default:
	}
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

	// Calculate accept key: SHA1(key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11")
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

	// Write HTTP 101 Switching Protocols response
	resp := fmt.Sprintf("HTTP/1.1 101 Switching Protocols\r\n"+
		"Upgrade: websocket\r\n"+
		"Connection: Upgrade\r\n"+
		"Sec-WebSocket-Accept: %s\r\n\r\n", acceptKey)
	_, _ = bufrw.WriteString(resp)
	_ = bufrw.Flush()

	h.mu.Lock()
	h.clients[conn] = make(map[string]bool)
	h.mu.Unlock()

	defer func() {
		h.mu.Lock()
		delete(h.clients, conn)
		h.mu.Unlock()
		_ = conn.Close()
	}()

	// Read loop
	for {
		frame, err := readWSFrame(bufrw.Reader)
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
			// Reply STOMP CONNECTED
			reply := "CONNECTED\nversion:1.2\nheart-beat:10000,10000\n\n\x00"
			_ = writeWSFrame(conn, []byte(reply))
		} else if cmd == "SUBSCRIBE" {
			for _, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest := strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
					h.mu.Lock()
					if subs, ok := h.clients[conn]; ok {
						subs[dest] = true
					}
					h.mu.Unlock()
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
					h.broadcastTopic(dest, payload)
				} else {
					h.broadcastTopic(dest, body)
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
				h.broadcastTopic(dest, payload)
			}
		}
	}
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
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusOK)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	log.Println("[Go-Backend] Initializing Lymora LAN Go Backend Engine...")

	httpPort := 8085
	if p := os.Getenv("HTTP_PORT"); p != "" {
		if val, err := strconv.Atoi(p); err == nil && val > 0 {
			httpPort = val
		}
	} else if p := os.Getenv("PORT"); p != "" {
		if val, err := strconv.Atoi(p); err == nil && val > 0 {
			httpPort = val
		}
	}

	tcpPort := 8889
	if p := os.Getenv("TCP_PORT"); p != "" {
		if val, err := strconv.Atoi(p); err == nil && val > 0 {
			tcpPort = val
		}
	}

	discoveryPort := 8888
	if p := os.Getenv("DISCOVERY_PORT"); p != "" {
		if val, err := strconv.Atoi(p); err == nil && val > 0 {
			discoveryPort = val
		}
	}

	dataDir := "./data"
	if d := os.Getenv("DATA_DIR"); d != "" {
		dataDir = d
	}

	cfg := Config{
		HTTPPort:          httpPort,
		DiscoveryPort:     discoveryPort,
		TCPPort:           tcpPort,
		BroadcastInterval: 2 * time.Second,
		SweepInterval:     25 * time.Second,
		PeerTimeout:       30 * time.Second,
		DataDir:           dataDir,
	}

	wsHub := newWSHub()
	store := newStore(cfg.DataDir, wsHub)
	store.profile.TCPPort = cfg.TCPPort
	if d := os.Getenv("DISPLAY_NAME"); d != "" {
		store.profile.DisplayName = d
	}
	if h := os.Getenv("DEVICE_NAME"); h != "" {
		store.profile.Hostname = h
		if os.Getenv("DISPLAY_NAME") == "" {
			store.profile.DisplayName = h
		}
	}

	// Resolve local IP address
	localIP := resolveLocalIPv4()
	store.updateActiveIP(localIP)
	log.Printf("[Go-Backend] Detected active network IP: %s (hostname: %s)", localIP, store.profile.Hostname)

	// Start UDP Discovery Service
	udpService := newUDPDiscovery(cfg, store)
	store.udpService = udpService
	if err := udpService.Start(); err != nil {
		log.Fatalf("[Go-Backend] Failed to start UDP Discovery: %v", err)
	}

	// Start TCP Messaging Service
	tcpService := newTCPMessaging(cfg, store)
	if err := tcpService.Start(); err != nil {
		log.Fatalf("[Go-Backend] Failed to start TCP Messaging: %v", err)
	}

	// Setup HTTP REST mux
	mux := http.NewServeMux()

	// WebSocket endpoint
	mux.HandleFunc("/ws-messenger", wsHub.HandleWebSocket)
	mux.HandleFunc("/ws", wsHub.HandleWebSocket)

	// /api/health
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":    "UP",
			"appName":   "Lymora LAN",
			"timestamp": time.Now().UnixMilli(),
			"port":      cfg.HTTPPort,
		})
	})

	// /api/peers and /api/peers/all and /api/peers/online
	mux.HandleFunc("/api/peers", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.getAllPeers())
	})
	mux.HandleFunc("/api/peers/all", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.getAllPeers())
	})
	mux.HandleFunc("/api/peers/online", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.getOnlinePeers())
	})

	// /api/peers/manual
	mux.HandleFunc("/api/peers/manual", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			IPAddress   string `json:"ipAddress"`
			TCPPort     int    `json:"tcpPort"`
			DisplayName string `json:"displayName"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		if req.TCPPort == 0 {
			req.TCPPort = cfg.TCPPort
		}
		peerID := fmt.Sprintf("%s:%d", req.IPAddress, req.TCPPort)
		peer := &Peer{
			ID:              peerID,
			DisplayName:     req.DisplayName,
			IPAddress:       req.IPAddress,
			TCPPort:         req.TCPPort,
			Status:          "ONLINE",
			LastSeenEpochMs: time.Now().UnixMilli(),
		}
		store.upsertPeer(peer)
		udpService.sendDirectPresence(req.IPAddress, "PING")

		go func() {
			self := store.getSelfPeer()
			if ok, name := tcpPingPeer(req.IPAddress, req.TCPPort, 1500*time.Millisecond, self, store.instanceID); ok {
				store.mu.Lock()
				if p, ok := store.peers[peerID]; ok {
					p.Status = "ONLINE"
					p.LastSeenEpochMs = time.Now().UnixMilli()
					if name != "" {
						p.DisplayName = name
					}
				}
				store.mu.Unlock()
				store.wsHub.broadcastTopic("/topic/peers", store.getAllPeers())
			}
		}()

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(peer)
	})

	// /api/peers/ping: Dedicated endpoint to ping an offline/target peer via UDP presence + TCP probe
	mux.HandleFunc("/api/peers/ping", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req struct {
			PeerID    string `json:"peerId"`
			IPAddress string `json:"ipAddress"`
			TCPPort   int    `json:"tcpPort"`
		}
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		targetIP := strings.TrimSpace(req.IPAddress)
		targetPort := req.TCPPort
		if targetPort <= 0 {
			targetPort = cfg.TCPPort
		}
		if targetIP == "" && req.PeerID != "" {
			parts := strings.Split(req.PeerID, ":")
			if len(parts) >= 1 {
				targetIP = strings.TrimSpace(parts[0])
			}
			if len(parts) >= 2 {
				if p, err := strconv.Atoi(parts[1]); err == nil && p > 0 {
					targetPort = p
				}
			}
		}

		if targetIP == "" {
			http.Error(w, "Missing ipAddress or peerId", http.StatusBadRequest)
			return
		}

		// 1. Send direct UDP presence PING packet
		udpService.sendDirectPresence(targetIP, "PING")

		// 2. TCP PING handshake (registers us on the remote peer as well)
		reachable := false
		var dialError error
		startTime := time.Now()
		self := store.getSelfPeer()
		ok, _ := tcpPingPeer(targetIP, targetPort, 2500*time.Millisecond, self, store.instanceID)
		latencyMs := time.Since(startTime).Milliseconds()
		if ok {
			reachable = true
			store.mu.Lock()
			peerKey := fmt.Sprintf("%s:%d", targetIP, targetPort)
			if p, ok := store.peers[peerKey]; ok {
				p.Status = "ONLINE"
				p.LastSeenEpochMs = time.Now().UnixMilli()
			}
			store.mu.Unlock()
			store.wsHub.broadcastTopic("/topic/peers", store.getAllPeers())
		} else {
			dialError = fmt.Errorf("tcp ping to %s:%d failed", targetIP, targetPort)
		}

		status := "PING_SENT"
		if reachable {
			status = "ONLINE"
		}

		errStr := ""
		if dialError != nil {
			errStr = dialError.Error()
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"success":   reachable,
			"ipAddress": targetIP,
			"tcpPort":   targetPort,
			"reachable": reachable,
			"latencyMs": latencyMs,
			"error":     errStr,
			"status":    status,
			"timestamp": time.Now().UnixMilli(),
		})
	})

	// /api/peers/scan and /api/peers/rescan
	scanHandler := func(w http.ResponseWriter, r *http.Request) {
		go func() {
			udpService.broadcastPresence("ONLINE")
			udpService.triggerSubnetSweep()
		}()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.getSelfPeer())
	}
	mux.HandleFunc("/api/peers/scan", scanHandler)
	mux.HandleFunc("/api/peers/rescan", scanHandler)

	// /api/profile
	mux.HandleFunc("/api/profile", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Method == http.MethodPut {
			var req struct {
				DisplayName      string  `json:"displayName"`
				ManualIPOverride *string `json:"manualIpOverride"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err == nil {
				store.mu.Lock()
				if req.DisplayName != "" {
					store.profile.DisplayName = req.DisplayName
				}
				if req.ManualIPOverride != nil {
					store.profile.ManualIPOverride = *req.ManualIPOverride
				}
				store.mu.Unlock()
				store.saveToDisk()
				udpService.broadcastPresence("ONLINE")
			}
		}
		_ = json.NewEncoder(w).Encode(store.getSelfPeer())
	})

	// /api/profile/refresh
	mux.HandleFunc("/api/profile/refresh", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.getSelfPeer())
	})

	// /api/network/refresh
	mux.HandleFunc("/api/network/refresh", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.URL.Query().Get("force") == "true" {
			newIP := resolveLocalIPv4()
			store.updateActiveIP(newIP)
			go udpService.triggerSubnetSweep()
		}

		self := store.getSelfPeer()
		adapters := getAllAdapters()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":           "ACTIVE",
			"lanEngineActive":  true,
			"ipAddress":        self.IPAddress,
			"displayName":      self.DisplayName,
			"hostname":         self.Hostname,
			"tcpPort":          self.TCPPort,
			"autoDetectedIp":   self.AutoDetectedIP,
			"manualIpOverride": self.ManualIPOverride,
			"adapters":         adapters,
			"timestamp":        time.Now().UnixMilli(),
		})
	})

	// /api/network/adapters
	mux.HandleFunc("/api/network/adapters", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(getAllAdapters())
	})

	// /api/status
	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) {
		self := store.getSelfPeer()
		ip := self.IPAddress
		isSocketActive := ip != "" && ip != "127.0.0.1"
		statusStr := "SEARCHING"
		msgStr := "Searching for Network"
		if isSocketActive {
			statusStr = "ACTIVE"
			msgStr = "LAN Engine Active"
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":          statusStr,
			"lanEngineActive": isSocketActive,
			"message":         msgStr,
			"displayName":     self.DisplayName,
			"ipAddress":       self.IPAddress,
			"hostname":        self.Hostname,
			"tcpPort":         self.TCPPort,
		})
	})

	// /api/messages
	mux.HandleFunc("/api/messages", func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var req SendMessageRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}

		// Non-blocking async execution
		msg, err := tcpService.SendMessage(req.TargetPeerID, req.Body, req.Type)
		w.Header().Set("Content-Type", "application/json")
		if err != nil {
			w.WriteHeader(http.StatusGatewayTimeout)
			errMsg := err.Error()
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"error":        errMsg,
				"message":      errMsg,
				"errorMessage": errMsg,
				"status":       "FAILED",
				"id":           msg.ID,
				"payload":      msg,
			})
			return
		}
		_ = json.NewEncoder(w).Encode(msg)
	})

	// /api/messages/{peerId} and /api/messages/{peerId}/read and /api/messages/typing
	mux.HandleFunc("/api/messages/", func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/api/messages/")
		if path == "typing" {
			if r.Method != http.MethodPost {
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				TargetPeerID string `json:"targetPeerId"`
				IsTyping     bool   `json:"isTyping"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			self := store.getSelfPeer()
			peerKey := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
			payload := map[string]interface{}{
				"peerId":       peerKey,
				"from":         self.DisplayName,
				"senderIp":     self.IPAddress,
				"targetPeerId": req.TargetPeerID,
				"isTyping":     req.IsTyping,
				"event":        "typing",
				"timestamp":    time.Now().UnixMilli(),
			}
			wsHub.broadcastTopic("/topic/typing", payload)

			if req.TargetPeerID != "" && req.TargetPeerID != "self-station" {
				targetIP := req.TargetPeerID
				if strings.Contains(targetIP, ":") {
					targetIP = strings.Split(targetIP, ":")[0]
				} else {
					store.mu.RLock()
					if p, ok := store.peers[req.TargetPeerID]; ok && p != nil {
						targetIP = p.IPAddress
					}
					store.mu.RUnlock()
				}

				// 1. Ultra-fast direct UDP typing packet (< 1ms latency across LAN)
				udpService.sendDirectTyping(targetIP, req.IsTyping, req.TargetPeerID)

				// 2. Non-blocking TCP typing fallback
				go func() {
					isTypingStr := "false"
					if req.IsTyping {
						isTypingStr = "true"
					}
					_, _ = tcpService.SendMessage(req.TargetPeerID, isTypingStr, "TYPING")
				}()
			}

			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true})
			return
		}

		if strings.HasSuffix(path, "/read") {
			peerID := strings.TrimSuffix(path, "/read")
			store.markRead(peerID)
			var bodyMap map[string]string
			if r.Body != nil {
				_ = json.NewDecoder(r.Body).Decode(&bodyMap)
			}
			if msgID, ok := bodyMap["messageId"]; ok && msgID != "" {
				tcpService.SendReadReceipt(peerID, msgID)
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]string{"status": "marked_read", "peerId": peerID})
			return
		}

		peerID := path
		msgs := store.getMessages(peerID)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(msgs)
	})

	// /api/settings/appear-offline
	mux.HandleFunc("/api/settings/appear-offline", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			var body struct {
				AppearOffline bool `json:"appearOffline"`
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			udpService.SetAppearOffline(body.AppearOffline)
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{
				"appearOffline": udpService.IsAppearOffline(),
				"success":       true,
			})
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"appearOffline": udpService.IsAppearOffline(),
		})
	})

	// /api/diagnostics
	mux.HandleFunc("/api/diagnostics", func(w http.ResponseWriter, r *http.Request) {
		self := store.getSelfPeer()
		onlinePeers := store.getOnlinePeers()
		adapters := getAllAdapters()

		var lastSentStr, lastRecvStr string
		lastSentMs := udpService.lastSent.Load()
		if lastSentMs > 0 {
			lastSentStr = time.UnixMilli(lastSentMs).Format("15:04:05")
		} else {
			lastSentStr = "Never"
		}
		lastRecvMs := udpService.lastReceived.Load()
		if lastRecvMs > 0 {
			lastRecvStr = time.UnixMilli(lastRecvMs).Format("15:04:05")
		} else {
			lastRecvStr = "Waiting..."
		}

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":                   "UP",
			"engine":                   "Go-P2P-Native",
			"backendReachable":         true,
			"activeIp":                 self.IPAddress,
			"autoDetectedIp":           self.AutoDetectedIP,
			"manualIpOverride":        self.ManualIPOverride,
			"hostname":                 self.Hostname,
			"resolvedViaNetworkUtils":  self.IPAddress,
			"osName":                   runtime.GOOS,
			"osVersion":                "1.0",
			"osArch":                   runtime.GOARCH,
			"self":                     self,
			"onlinePeersCount":         len(onlinePeers),
			"allPeersCount":            len(store.getAllPeers()),
			"peersFound":               len(store.getAllPeers()),
			"discoveryPort":            cfg.DiscoveryPort,
			"tcpPort":                  cfg.TCPPort,
			"httpPort":                 cfg.HTTPPort,
			"udpBound":                 udpService.conn != nil,
			"tcpBound":                 tcpService.listener != nil,
			"interfaceName":            self.Hostname,
			"ipAddress":                self.IPAddress,
			"lastDiscoveryPacketSent":  lastSentStr,
			"lastDiscoveryPacketRecv":  lastRecvStr,
			"lastSentEpochMs":          lastSentMs,
			"lastRecvEpochMs":          lastRecvMs,
			"appearOffline":            udpService.IsAppearOffline(),
			"timestamp":                time.Now().UnixMilli(),
			"adapters":                 adapters,
		})
	})

	listener, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", cfg.HTTPPort))
	if err != nil {
		log.Fatalf("[Go-Backend] Failed to bind HTTP server port %d: %v. Another process is already occupying this port.", cfg.HTTPPort, err)
	}

	server := &http.Server{
		Handler: corsMiddleware(mux),
	}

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
