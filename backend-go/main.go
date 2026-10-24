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
	DiagnosticID          string `json:"diagnosticId,omitempty"`
	ID                    string `json:"id"`
	Seq                   uint64 `json:"seq,omitempty"`
	LocalReceiveTimestamp int64  `json:"localReceiveTimestamp,omitempty"`
	Type                  string `json:"type"` // text, READ_RECEIPT
	From                  string `json:"from"`
	SenderPeerID          string `json:"senderPeerId,omitempty"`
	To                    string `json:"to"`
	TargetPeerID          string `json:"targetPeerId,omitempty"`
	Body                  string `json:"body"`
	Timestamp             int64  `json:"timestamp"`
	CreatedAt             int64  `json:"createdAt,omitempty"`
	NextRetryTime         int64  `json:"nextRetryTime,omitempty"`
	AttemptCount          int    `json:"attemptCount,omitempty"`
	Outgoing              bool   `json:"outgoing"`
	Status                string `json:"status"` // SENDING, SENT, DELIVERED, READ, FAILED
	ErrorMessage          string `json:"errorMessage,omitempty"`
	Transport             string `json:"transport,omitempty"` // TCP or UDP
	AdvertisedIP          string `json:"advertisedIp,omitempty"`
	DisplayName           string `json:"displayName,omitempty"`
	TCPPort               int    `json:"tcpPort,omitempty"`
}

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

// SendMessageRequest is incoming REST payload for sending messages
type SendMessageRequest struct {
	DiagnosticID      string  `json:"diagnosticId,omitempty"`
	UISendToRequestMs float64 `json:"uiSendToRequestMs,omitempty"`
	ID                string  `json:"id,omitempty"`
	TargetPeerID      string  `json:"targetPeerId"`
	Body              string  `json:"body"`
	Type              string  `json:"type"`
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

// HopTimings tracks millisecond breakdown across sender and receiver hops
type HopTimings struct {
	MessageID            string `json:"messageId"`
	SenderUIRecvToDialMs int64  `json:"senderUiRecvToDialMs"`
	SenderDialMs         int64  `json:"senderDialMs"`
	SenderWriteMs        int64  `json:"senderWriteMs"`
	SenderAckMs          int64  `json:"senderAckMs"`
	SenderTotalMs        int64  `json:"senderTotalMs"`
	ReceiverReadMs       int64  `json:"receiverReadMs"`
	ReceiverAckMs        int64  `json:"receiverAckMs"`
	ReceiverStoreMs      int64  `json:"receiverStoreMs"`
	ReceiverBroadcastMs  int64  `json:"receiverBroadcastMs"`
	ReceiverTotalMs      int64  `json:"receiverTotalMs"`
	RoundTripMs          int64  `json:"roundTripMs"`
	Timestamp            int64  `json:"timestamp"`
}

// Store holds peers and messages with thread safety and background atomic file persistence
type Store struct {
	diagnostics       *DiagnosticLog
	mu                sync.RWMutex
	peers             map[string]*Peer
	messages          map[string][]*MessagePayload // targetPeerID -> messages
	profile           Profile
	instanceID        string
	dataFile          string
	wsHub             *WSHub
	udpService        *UDPDiscovery
	tcpService        *TCPMessaging
	outbox            *OutboxService
	persistenceWriter *DBPersistenceWriter
	hopMu             sync.RWMutex
	recentHops        []HopTimings
	seqMu             sync.Mutex
	seqNums           map[string]uint64
}

// DBPersistenceWriter writes database state atomically in the background with debouncing
type DBPersistenceWriter struct {
	doneCh   chan struct{}
	dataFile string
	store    *Store
	notifyCh chan struct{}
	stopCh   chan struct{}
}

func newDBPersistenceWriter(dataFile string, store *Store) *DBPersistenceWriter {
	w := &DBPersistenceWriter{
		doneCh:   make(chan struct{}),
		dataFile: dataFile,
		store:    store,
		notifyCh: make(chan struct{}, 1),
		stopCh:   make(chan struct{}),
	}
	go w.loop()
	return w
}

func (w *DBPersistenceWriter) notify() {
	select {
	case w.notifyCh <- struct{}{}:
	default:
	}
}

func (w *DBPersistenceWriter) loop() {
	defer close(w.doneCh)
	var timer *time.Timer
	var timerCh <-chan time.Time

	for {
		select {
		case <-w.stopCh:
			w.flushAtomic()
			return
		case <-w.notifyCh:
			// Requirement 2a: Debounced to at most once per second
			if timer == nil {
				timer = time.NewTimer(1 * time.Second)
				timerCh = timer.C
			}
		case <-timerCh:
			timer = nil
			timerCh = nil
			w.flushAtomic()
		}
	}
}

func (w *DBPersistenceWriter) flushAtomic() {
	w.store.mu.RLock()
	profileCopy := w.store.profile
	peersCopy := make(map[string]*Peer, len(w.store.peers))
	for k, v := range w.store.peers {
		if v != nil {
			p := *v
			peersCopy[k] = &p
		}
	}
	messagesCopy := make(map[string][]*MessagePayload, len(w.store.messages))
	for k, list := range w.store.messages {
		listCopy := make([]*MessagePayload, len(list))
		copy(listCopy, list)
		messagesCopy[k] = listCopy
	}
	w.store.mu.RUnlock()

	dump := struct {
		Profile  Profile                      `json:"profile"`
		Peers    map[string]*Peer             `json:"peers"`
		Messages map[string][]*MessagePayload `json:"messages"`
	}{
		Profile:  profileCopy,
		Peers:    peersCopy,
		Messages: messagesCopy,
	}

	data, err := json.MarshalIndent(dump, "", "  ")
	if err != nil {
		return
	}

	tmpFile := fmt.Sprintf("%s.tmp.%d", w.dataFile, time.Now().UnixNano())
	if err := os.WriteFile(tmpFile, data, 0644); err != nil {
		return
	}
	if err := os.Rename(tmpFile, w.dataFile); err != nil {
		log.Printf("[Persistence] rename failed: %v", err)
		return
	}
	for _, list := range messagesCopy {
		for _, m := range list {
			if m != nil {
				t := w.store.diagnostics.traceFor(m)
				if t == nil {
					continue
				}
				t.mu.Lock()
				recorded := t.diskRecorded
				t.diskRecorded = true
				t.mu.Unlock()
				if !recorded {
					t.mark("disk_flushed", "atomic rename completed")
				}
			}
		}
	}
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
		seqNums:    make(map[string]uint64),
		profile: Profile{
			DisplayName:      hostname,
			Hostname:         hostname,
			IPAddress:        "127.0.0.1",
			TCPPort:          8889,
			AutoDetectedIP:   "127.0.0.1",
			ManualIPOverride: "",
		},
	}
	s.diagnostics = &DiagnosticLog{}
	wsHub.diagnostics = s.diagnostics
	s.loadFromDisk()
	s.persistenceWriter = newDBPersistenceWriter(dataFile, s)
	return s
}

func (s *Store) getNextSeq(peerID string) uint64 {
	s.seqMu.Lock()
	defer s.seqMu.Unlock()
	if s.seqNums == nil {
		s.seqNums = make(map[string]uint64)
	}
	s.seqNums[peerID]++
	return s.seqNums[peerID]
}

func (s *Store) notifySave() {
	if s.persistenceWriter != nil {
		s.persistenceWriter.notify()
	}
}

func (s *Store) recordHopTiming(hop HopTimings) {
	s.hopMu.Lock()
	defer s.hopMu.Unlock()
	s.recentHops = append(s.recentHops, hop)
	if len(s.recentHops) > 50 {
		s.recentHops = s.recentHops[len(s.recentHops)-50:]
	}
}

func (s *Store) getRecentHops() []HopTimings {
	s.hopMu.RLock()
	defer s.hopMu.RUnlock()
	copied := make([]HopTimings, len(s.recentHops))
	copy(copied, s.recentHops)
	return copied
}

func (s *Store) getLastHop() *HopTimings {
	s.hopMu.RLock()
	defer s.hopMu.RUnlock()
	if len(s.recentHops) == 0 {
		return nil
	}
	last := s.recentHops[len(s.recentHops)-1]
	return &last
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
	s.notifySave()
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
	if s.tcpService != nil && s.tcpService.pool != nil {
		s.tcpService.pool.ResetAll()
	}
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
			if s.tcpService != nil && s.tcpService.pool != nil {
				s.tcpService.pool.Remove(p.ID)
				s.tcpService.pool.Remove(fmt.Sprintf("%s:%d", p.IPAddress, p.TCPPort))
			}
		}
	}
	s.mu.Unlock()

	if changed {
		s.wsHub.broadcastTopic("/topic/peers", s.getAllPeers())
	}
}

func (s *Store) addMessage(targetPeerID string, msg *MessagePayload) {
	trace := s.diagnostics.traceFor(msg)
	defer trace.mark("store_returned", "in-memory storage; disk flush is debounced separately")
	s.mu.Lock()

	// Robust deduplication: prevent duplicate bubbles by checking ID or (from, to, body, timestamp < 6s)
	existing := s.messages[targetPeerID]
	for idx, m := range existing {
		if m.ID == msg.ID {
			existing[idx] = msg
			s.mu.Unlock()
			s.notifySave()
			s.wsHub.broadcastTopic("/topic/messages", msg)
			return
		}
		if m.From == msg.From && m.Body == msg.Body && m.Outgoing == msg.Outgoing {
			timeDiff := m.Timestamp - msg.Timestamp
			if timeDiff < 0 {
				timeDiff = -timeDiff
			}
			if timeDiff < 6000 {
				if msg.Status != "" {
					m.Status = msg.Status
				}
				if msg.ErrorMessage != "" {
					m.ErrorMessage = msg.ErrorMessage
				}
				s.mu.Unlock()
				s.notifySave()
				return
			}
		}
	}

	s.messages[targetPeerID] = append(s.messages[targetPeerID], msg)
	s.mu.Unlock()

	s.notifySave()
	trace.mark("stored_in_memory", "disk notification queued, not yet durable")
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

func (s *Store) getMessagesPaged(peerID string, beforeSeq uint64, beforeTimestamp int64, limit int) []*MessagePayload {
	if limit <= 0 {
		limit = 50
	}
	all := s.getMessages(peerID)
	if len(all) == 0 {
		return []*MessagePayload{}
	}

	var filtered []*MessagePayload
	if beforeSeq > 0 {
		for _, m := range all {
			if m.Seq < beforeSeq {
				filtered = append(filtered, m)
			}
		}
	} else if beforeTimestamp > 0 {
		for _, m := range all {
			if m.Timestamp < beforeTimestamp {
				filtered = append(filtered, m)
			}
		}
	} else {
		filtered = all
	}

	if len(filtered) <= limit {
		return filtered
	}
	// Return the latest `limit` messages before the cutoff in chronological order
	return filtered[len(filtered)-limit:]
}

func (s *Store) updateMessage(msg *MessagePayload) {
	if msg == nil || msg.ID == "" {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()

	for _, list := range s.messages {
		for _, m := range list {
			if m.ID == msg.ID {
				m.Status = msg.Status
				m.ErrorMessage = msg.ErrorMessage
				m.AttemptCount = msg.AttemptCount
				m.NextRetryTime = msg.NextRetryTime
				if msg.Seq > 0 {
					m.Seq = msg.Seq
				}
				s.notifySave()
				return
			}
		}
	}
}

func (s *Store) deleteMessage(peerID, messageID string) bool {
	s.mu.Lock()
	defer s.mu.Unlock()

	cleanPeerIP := strings.Split(peerID, ":")[0]
	deleted := false

	for k, list := range s.messages {
		if k == peerID || strings.Split(k, ":")[0] == cleanPeerIP {
			newList := make([]*MessagePayload, 0, len(list))
			for _, m := range list {
				if m.ID == messageID {
					deleted = true
				} else {
					newList = append(newList, m)
				}
			}
			s.messages[k] = newList
		}
	}

	if deleted {
		s.notifySave()
	}
	return deleted
}

func (s *Store) retryMessage(peerID, messageID string) (*MessagePayload, error) {
	s.mu.Lock()
	var targetMsg *MessagePayload
	cleanPeerIP := strings.Split(peerID, ":")[0]
	for k, list := range s.messages {
		if k == peerID || strings.Split(k, ":")[0] == cleanPeerIP {
			for _, m := range list {
				if m.ID == messageID {
					targetMsg = m
					break
				}
			}
		}
		if targetMsg != nil {
			break
		}
	}

	if targetMsg == nil {
		s.mu.Unlock()
		return nil, fmt.Errorf("message %s not found", messageID)
	}

	targetMsg.Status = "SENDING"
	targetMsg.ErrorMessage = ""
	targetMsg.CreatedAt = time.Now().UnixMilli()
	targetMsg.NextRetryTime = time.Now().UnixMilli()
	targetMsg.AttemptCount = 0
	s.mu.Unlock()

	s.notifySave()
	s.wsHub.broadcastTopic("/topic/messages", targetMsg)
	if s.outbox != nil {
		s.outbox.Trigger()
	}
	return targetMsg, nil
}

func (s *Store) markRead(peerID string) {
	s.mu.Lock()
	cleanPeerIP := strings.Split(peerID, ":")[0]
	targetKeys := map[string]bool{peerID: true, cleanPeerIP: true}
	if p, ok := s.peers[peerID]; ok {
		targetKeys[p.ID] = true
		targetKeys[p.IPAddress] = true
		targetKeys[p.DisplayName] = true
	} else {
		for _, p := range s.peers {
			if p.IPAddress == cleanPeerIP || p.DisplayName == peerID || p.Hostname == peerID {
				targetKeys[p.ID] = true
				targetKeys[p.IPAddress] = true
				targetKeys[p.DisplayName] = true
			}
		}
	}

	changed := false
	for k, list := range s.messages {
		kClean := strings.Split(k, ":")[0]
		if targetKeys[k] || targetKeys[kClean] {
			for _, m := range list {
				if !m.Outgoing && m.Status != "READ" {
					m.Status = "READ"
					changed = true
				}
			}
		}
	}
	s.mu.Unlock()
	if changed {
		s.notifySave()
		s.wsHub.broadcastTopic("/topic/peers", s.getAllPeers())
	}
}

func (s *Store) clearMessages(targetPeerID string) {
	s.mu.Lock()
	cleanPeerIP := strings.Split(targetPeerID, ":")[0]
	for k := range s.messages {
		kClean := strings.Split(k, ":")[0]
		if k == targetPeerID || kClean == cleanPeerIP || (cleanPeerIP != "" && strings.HasPrefix(k, cleanPeerIP)) {
			delete(s.messages, k)
		}
	}
	s.mu.Unlock()
	s.notifySave()
	s.wsHub.broadcastTopic("/topic/messages/cleared", map[string]interface{}{
		"peerId": targetPeerID,
	})
}

func (s *Store) setPeerOffline(peerID string) {
	s.mu.Lock()
	changed := false
	cleanTarget := strings.Split(peerID, ":")[0]
	for id, p := range s.peers {
		if id == peerID || p.IPAddress == cleanTarget || p.ID == peerID {
			if p.Status != "OFFLINE" {
				p.Status = "OFFLINE"
				changed = true
			}
		}
	}
	s.mu.Unlock()
	if changed {
		s.wsHub.broadcastTopic("/topic/peers", s.getAllPeers())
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
// UDP Discovery Service (Mutual 2-Way Handshake + Subnet Sweep)
// -------------------------------------------------------------

type UDPDiscovery struct {
	cfg           Config
	store         *Store
	conn          *net.UDPConn
	isSweeping    atomic.Bool
	appearOffline atomic.Bool
	lastSent      atomic.Int64
	lastReceived  atomic.Int64
	packetsSent   atomic.Uint64
	packetsRecv   atomic.Uint64
	bindFailed    atomic.Bool
	startTimeMs   int64

	telemetryMu       sync.RWMutex
	lastRecvIP        string
	lastRecvType      string
	lastSentTarget    string
	distinctSourceIPs map[string]int64
	lastReplySent     map[string]int64
	stopChan          chan struct{}
}

func newUDPDiscovery(cfg Config, store *Store) *UDPDiscovery {
	return &UDPDiscovery{
		cfg:               cfg,
		store:             store,
		startTimeMs:       time.Now().UnixMilli(),
		distinctSourceIPs: make(map[string]int64),
		lastReplySent:     make(map[string]int64),
		stopChan:          make(chan struct{}),
	}
}

func (u *UDPDiscovery) SetAppearOffline(val bool) {
	u.appearOffline.Store(val)
	if val {
		u.broadcastPresence("BYE")
		log.Println("[DiscoveryService] Appear Offline enabled. Presence broadcasts paused.")
	} else {
		u.broadcastPresence("HELLO")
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
		u.bindFailed.Store(true)
		return fmt.Errorf("failed to bind UDP discovery port %d: %w", u.cfg.DiscoveryPort, err)
	}
	u.conn = conn
	u.bindFailed.Store(false)
	log.Printf("[DiscoveryService] UDP DatagramSocket bound on 0.0.0.0:%d", u.cfg.DiscoveryPort)

	// 1. Launch listener goroutine
	go u.listenLoop()

	// 2. Launch continuous periodic broadcast (announcements continue for as long as app runs)
	go func() {
		ticker := time.NewTicker(u.cfg.BroadcastInterval)
		defer ticker.Stop()
		u.broadcastPresence("HELLO")

		for {
			select {
			case <-u.stopChan:
				return
			case <-ticker.C:
				u.broadcastPresence("HELLO")
			}
		}
	}()

	// 3. Launch periodic subnet sweep with backoff (frequent in first minute, then every 30-45s)
	go func() {
		time.Sleep(500 * time.Millisecond)
		u.triggerSubnetSweep()

		for {
			elapsed := time.Since(time.UnixMilli(u.startTimeMs))
			var waitInterval time.Duration
			if elapsed < 60*time.Second {
				waitInterval = 6 * time.Second
			} else {
				waitInterval = 30 * time.Second
			}

			select {
			case <-u.stopChan:
				return
			case <-time.After(waitInterval):
				u.triggerSubnetSweep()
			}
		}
	}()

	// 4. Launch periodic stale peer pruning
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
	select {
	case <-u.stopChan:
		return
	default:
		close(u.stopChan)
	}

	// Immediate departure announcement
	u.broadcastPresence("BYE")

	// Direct BYE to all known online peers
	u.store.mu.RLock()
	peersToNotify := make([]string, 0, len(u.store.peers))
	for _, p := range u.store.peers {
		if p.Status == "ONLINE" && p.IPAddress != "" {
			peersToNotify = append(peersToNotify, p.IPAddress)
		}
	}
	u.store.mu.RUnlock()

	for _, ip := range peersToNotify {
		u.sendDirectPresence(ip, "BYE")
	}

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
	readAt := time.Now()
	now := time.Now().UnixMilli()
	u.packetsRecv.Add(1)
	u.lastReceived.Store(now)

	var packet PresencePacket
	if err := json.Unmarshal(data, &packet); err != nil {
		return
	}

	peerIP := packet.AdvertisedIP
	if peerIP == "" || peerIP == "127.0.0.1" || peerIP == "localhost" || peerIP == "0.0.0.0" {
		peerIP = senderIP
	}

	// Strictly verify self: compare instance ID and local interface IPs (never filter by hostname alone!)
	if packet.ID == u.store.instanceID || u.store.isSelfPeer(peerIP, packet.TCPPort) || u.store.isSelfPeer(senderIP, packet.TCPPort) {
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
	u.telemetryMu.Lock()
	u.lastRecvIP = senderIP
	u.lastRecvType = normType
	u.distinctSourceIPs[senderIP] = now
	u.telemetryMu.Unlock()

	peerPort := packet.TCPPort
	if peerPort <= 0 {
		peerPort = u.cfg.TCPPort
	}
	peerID := fmt.Sprintf("%s:%d", peerIP, peerPort)

	if normType == "TYPING" {
		trace := u.store.diagnostics.begin(packet.DiagnosticID, "typing", "receiver", "UDP", senderIP)
		trace.mark("read_and_parsed", fmt.Sprintf("parse and presence checks %.3fms", float64(time.Since(readAt).Microseconds())/1000))
		trace.mark("ack_not_applicable", "UDP typing is fire-and-forget")
		isTyping := packet.Body == "true" || packet.Body == "1"
		u.store.mu.Lock()
		if p, ok := u.store.peers[peerID]; ok {
			p.Status = "ONLINE"
			p.LastSeenEpochMs = now
		}
		u.store.mu.Unlock()
		u.store.wsHub.broadcastTopic("/topic/typing", map[string]interface{}{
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
		u.store.mu.Lock()
		if p, ok := u.store.peers[peerID]; ok {
			p.Status = "OFFLINE"
			p.LastSeenEpochMs = now
		}
		u.store.mu.Unlock()
		u.store.wsHub.broadcastTopic("/topic/peers", u.store.getAllPeers())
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

	isNew := u.store.upsertPeer(peer)
	if isNew {
		log.Printf("[DiscoveryService] Discovered online peer via %s: '%s' (%s:%d)", normType, peer.DisplayName, peer.IPAddress, peer.TCPPort)
	}
	u.store.wsHub.broadcastTopic("/topic/peers", u.store.getAllPeers())

	// Requirement 4: Pre-warm TCP connection in background when a peer is discovered
	if u.store.tcpService != nil {
		u.store.tcpService.Prewarm(peerID)
	}

	// Two-way handshake execution:
	// When we receive a HELLO (presence packet) from an unknown or offline peer,
	// send a direct REPLY packet directly to that peer's IP on discovery port,
	// so the sender learns about us even if it cannot hear our broadcasts.
	// PREVENT REPLY LOOPS: Reply ONLY to HELLO-type packets, NEVER to REPLY-type packets,
	// and rate-limit replies to at most once per 2.5 seconds per peer IP.
	if normType == "HELLO" && !u.appearOffline.Load() {
		u.telemetryMu.Lock()
		lastReply := u.lastReplySent[peerIP]
		shouldReply := (now - lastReply) > 2500
		if shouldReply {
			u.lastReplySent[peerIP] = now
		}
		u.telemetryMu.Unlock()

		if shouldReply {
			u.sendDirectPresence(peerIP, "REPLY")

			// Also initiate a quick TCP ping if this is a newly discovered peer,
			// ensuring bidirectional registration across both UDP and TCP channels!
			if isNew {
				go func(ip string, port int) {
					self := u.store.getSelfPeer()
					_, _ = tcpPingPeer(ip, port, 1500*time.Millisecond, self, u.store.instanceID)
				}(peerIP, peerPort)
			}
		}
	}
}

func (u *UDPDiscovery) broadcastPresence(packetType string) {
	if u.conn == nil {
		return
	}
	if (packetType == "ONLINE" || packetType == "HELLO") && u.appearOffline.Load() {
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
	if packetType == "BYE" || packetType == "LEAVING" {
		packet.Status = "OFFLINE"
	}

	bytes, err := json.Marshal(packet)
	if err != nil {
		return
	}

	now := time.Now().UnixMilli()
	u.lastSent.Store(now)
	u.packetsSent.Add(1)

	u.telemetryMu.Lock()
	u.lastSentTarget = fmt.Sprintf("Broadcast (255.255.255.255:%d)", u.cfg.DiscoveryPort)
	u.telemetryMu.Unlock()

	// 1. General IPv4 broadcast
	bcastAddr := &net.UDPAddr{IP: net.IPv4bcast, Port: u.cfg.DiscoveryPort}
	_, _ = u.conn.WriteToUDP(bytes, bcastAddr)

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
	if packetType == "BYE" {
		packet.Status = "OFFLINE"
	}
	bytes, _ := json.Marshal(packet)

	now := time.Now().UnixMilli()
	u.lastSent.Store(now)
	u.packetsSent.Add(1)

	targetAddr := fmt.Sprintf("%s:%d", ip, u.cfg.DiscoveryPort)
	u.telemetryMu.Lock()
	u.lastSentTarget = targetAddr
	u.telemetryMu.Unlock()

	_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.cfg.DiscoveryPort})
}

func (u *UDPDiscovery) sendDirectTyping(targetIP string, isTyping bool, targetPeerID string, trace *DiagnosticTrace) {
	trace.mark("udp_dispatch_started", "target resolved")
	if u.conn == nil || targetIP == "" {
		trace.mark("not_written", "UDP socket or target unavailable")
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
		DiagnosticID: trace.EventID,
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

	now := time.Now().UnixMilli()
	u.lastSent.Store(now)
	u.packetsSent.Add(1)

	targetAddr := fmt.Sprintf("%s:%d", targetIP, u.cfg.DiscoveryPort)
	u.telemetryMu.Lock()
	u.lastSentTarget = targetAddr
	u.telemetryMu.Unlock()

	trace.attempt(targetAddr, false)
	_, err := u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: u.cfg.DiscoveryPort})
	trace.failure(err)
	trace.mark("write_completed", "UDP write completed; no delivery acknowledgement")
	if err == nil {
		trace.mark("written", "UDP, local source address chosen by OS is NOT VERIFIED")
	}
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
		_, _ = u.conn.WriteToUDP(bytes, &net.UDPAddr{IP: targetIP, Port: u.cfg.DiscoveryPort})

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
				u.sendDirectPresence(ip, "HELLO")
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
	mu      sync.Mutex
	seenIDs map[string]int64
	ring    []string
	head    int
	maxSize int
}

func newDeduplicator(maxSize int) *Deduplicator {
	if maxSize <= 0 {
		maxSize = 1000
	}
	return &Deduplicator{
		seenIDs: make(map[string]int64, maxSize),
		ring:    make([]string, maxSize),
		maxSize: maxSize,
	}
}

func (d *Deduplicator) MarkSeen(id string) bool {
	if id == "" {
		return false
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	if _, exists := d.seenIDs[id]; exists {
		return true // duplicate
	}
	oldID := d.ring[d.head]
	if oldID != "" {
		delete(d.seenIDs, oldID)
	}
	d.ring[d.head] = id
	d.seenIDs[id] = time.Now().UnixMilli()
	d.head = (d.head + 1) % d.maxSize
	return false
}

// -------------------------------------------------------------
// Pooled TCP Connections (Part 1: Stale Connection Prevention)
// -------------------------------------------------------------

type PooledConn struct {
	peerID          string
	targetAddr      string
	conn            net.Conn
	reader          *bufio.Reader
	createdAt       time.Time
	lastUsedAt      time.Time
	lastHeartbeatAt time.Time
	lastRTTMs       int64
	missedPings     int
	isAlive         bool
	mu              sync.Mutex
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
	tm               *TCPMessaging
	mu               sync.RWMutex
	conns            map[string]*PooledConn
	retriesPerformed atomic.Int64
	stopCh           chan struct{}
}

func newPeerConnectionPool(tm *TCPMessaging) *PeerConnectionPool {
	p := &PeerConnectionPool{
		tm:     tm,
		conns:  make(map[string]*PooledConn),
		stopCh: make(chan struct{}),
	}
	go p.heartbeatLoop()
	return p
}

func (p *PeerConnectionPool) dialTCP(targetAddr string, timeout time.Duration) (net.Conn, *bufio.Reader, error) {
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
	p.mu.Lock()
	if pc, exists := p.conns[targetAddr]; exists && pc.isAlive {
		p.mu.Unlock()
		return pc, nil
	}
	p.mu.Unlock()

	conn, reader, err := p.dialTCP(targetAddr, 2*time.Second)
	if err != nil {
		return nil, err
	}

	pc := &PooledConn{
		peerID:          peerID,
		targetAddr:      targetAddr,
		conn:            conn,
		reader:          reader,
		createdAt:       time.Now(),
		lastUsedAt:      time.Now(),
		lastHeartbeatAt: time.Now(),
		isAlive:         true,
	}

	p.mu.Lock()
	if existing, ok := p.conns[targetAddr]; ok && existing.isAlive {
		p.mu.Unlock()
		_ = conn.Close()
		return existing, nil
	}
	p.conns[targetAddr] = pc
	if peerID != "" && peerID != targetAddr {
		p.conns[peerID] = pc
	}
	p.mu.Unlock()

	return pc, nil
}

func (p *PeerConnectionPool) Remove(target string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	pc, ok := p.conns[target]
	if !ok {
		return
	}
	pc.mu.Lock()
	pc.isAlive = false
	if pc.conn != nil {
		_ = pc.conn.Close()
	}
	pc.mu.Unlock()

	delete(p.conns, pc.targetAddr)
	if pc.peerID != "" {
		delete(p.conns, pc.peerID)
	}
}

func (p *PeerConnectionPool) ResetAll() {
	p.mu.Lock()
	defer p.mu.Unlock()
	for _, pc := range p.conns {
		pc.mu.Lock()
		pc.isAlive = false
		if pc.conn != nil {
			_ = pc.conn.Close()
		}
		pc.mu.Unlock()
	}
	p.conns = make(map[string]*PooledConn)
	log.Printf("[P2P-Pool] Reset all pooled connections.")
}

func (p *PeerConnectionPool) Prewarm(peerID, targetAddr string) {
	go func() {
		p.mu.RLock()
		if pc, exists := p.conns[targetAddr]; exists && pc.isAlive {
			p.mu.RUnlock()
			return
		}
		p.mu.RUnlock()

		pc, err := p.GetOrCreate(peerID, targetAddr)
		if err == nil && pc != nil {
			log.Printf("[P2P-Pool] Successfully pre-warmed connection to %s (%s)", peerID, targetAddr)
		}
	}()
}

func (p *PeerConnectionPool) Count() int {
	p.mu.RLock()
	defer p.mu.RUnlock()
	seen := make(map[*PooledConn]bool)
	for _, pc := range p.conns {
		if pc != nil && pc.isAlive {
			seen[pc] = true
		}
	}
	return len(seen)
}

func (p *PeerConnectionPool) GetStats() []ConnectionPoolStats {
	p.mu.RLock()
	defer p.mu.RUnlock()
	now := time.Now()
	seen := make(map[*PooledConn]bool)
	stats := make([]ConnectionPoolStats, 0)

	for _, pc := range p.conns {
		if pc == nil || seen[pc] {
			continue
		}
		seen[pc] = true
		status := "HEALTHY"
		if !pc.isAlive {
			status = "CLOSED"
		} else if pc.missedPings > 0 {
			status = "DEGRADED"
		}

		stats = append(stats, ConnectionPoolStats{
			PeerID:            pc.peerID,
			TargetAddr:        pc.targetAddr,
			AgeSeconds:        int64(now.Sub(pc.createdAt).Seconds()),
			IdleSeconds:       int64(now.Sub(pc.lastUsedAt).Seconds()),
			LastHeartbeatTime: pc.lastHeartbeatAt.Format("15:04:05"),
			MissedPings:       pc.missedPings,
			RoundTripMs:       pc.lastRTTMs,
			Status:            status,
		})
	}
	return stats
}

// 3b: Application-level heartbeat on idle connections (tiny PING every ~10s, expect PONG, close after 2 missed)
func (p *PeerConnectionPool) heartbeatLoop() {
	ticker := time.NewTicker(10 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-p.stopCh:
			return
		case <-ticker.C:
			p.checkHeartbeats()
		}
	}
}

func (p *PeerConnectionPool) checkHeartbeats() {
	p.mu.RLock()
	uniqueConns := make(map[*PooledConn]struct{})
	for _, pc := range p.conns {
		if pc != nil && pc.isAlive {
			uniqueConns[pc] = struct{}{}
		}
	}
	p.mu.RUnlock()

	now := time.Now()
	for pc := range uniqueConns {
		if now.Sub(pc.lastUsedAt) < 8*time.Second {
			continue // Active recently, skip ping
		}

		go func(conn *PooledConn) {
			conn.mu.Lock()
			defer conn.mu.Unlock()
			if !conn.isAlive || conn.conn == nil {
				return
			}

			self := p.tm.store.getSelfPeer()
			pingPayload, _ := json.Marshal(MessagePayload{
				Type:         "PING",
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
			})

			_ = conn.conn.SetWriteDeadline(time.Now().Add(2 * time.Second))
			_ = conn.conn.SetReadDeadline(time.Now().Add(2 * time.Second))

			tPing := time.Now()
			_, err := conn.conn.Write(append(pingPayload, '\n'))
			if err != nil {
				conn.missedPings++
				if conn.missedPings >= 2 {
					conn.isAlive = false
					_ = conn.conn.Close()
					p.Remove(conn.targetAddr)
				}
				return
			}

			line, err := conn.reader.ReadBytes('\n')
			if err != nil || len(line) == 0 {
				conn.missedPings++
				if conn.missedPings >= 2 {
					conn.isAlive = false
					_ = conn.conn.Close()
					p.Remove(conn.targetAddr)
				}
				return
			}

			conn.missedPings = 0
			conn.lastHeartbeatAt = time.Now()
			conn.lastRTTMs = time.Since(tPing).Milliseconds()
		}(pc)
	}
}

// -------------------------------------------------------------
// TCP Messaging Service (P2P Sockets with strict timeouts)
// -------------------------------------------------------------

type OutboundTask struct {
	trace        *DiagnosticTrace
	msgID        string
	targetPeerID string
	body         string
	msgType      string
	tRestRecv    time.Time
	resultCh     chan *SendMessageResult
}

type SendMessageResult struct {
	msg *MessagePayload
	err error
}

type PeerDispatcher struct {
	tm        *TCPMessaging
	mu        sync.Mutex
	peerChans map[string]chan *OutboundTask
}

func newPeerDispatcher(tm *TCPMessaging) *PeerDispatcher {
	return &PeerDispatcher{
		tm:        tm,
		peerChans: make(map[string]chan *OutboundTask),
	}
}

func (pd *PeerDispatcher) getOrCreatePeerChan(targetPeerID string) chan *OutboundTask {
	pd.mu.Lock()
	defer pd.mu.Unlock()

	cleanID := targetPeerID
	if ch, ok := pd.peerChans[cleanID]; ok {
		return ch
	}
	ch := make(chan *OutboundTask, 64)
	pd.peerChans[cleanID] = ch
	go pd.worker(cleanID, ch)
	return ch
}

func (pd *PeerDispatcher) worker(peerID string, ch chan *OutboundTask) {
	for task := range ch {
		msg, err := pd.tm.sendDirect(task.msgID, task.targetPeerID, task.body, task.msgType, task.tRestRecv, task.trace)
		if task.resultCh != nil {
			task.resultCh <- &SendMessageResult{msg: msg, err: err}
		}
	}
}

type TypingCoalescer struct {
	tm        *TCPMessaging
	mu        sync.Mutex
	peerState map[string]*peerTypingState
}

type peerTypingState struct {
	mu           sync.Mutex
	targetPeerID string
	isTyping     bool
	lastSentMs   int64
	timer        *time.Timer
}

func newTypingCoalescer(tm *TCPMessaging) *TypingCoalescer {
	return &TypingCoalescer{
		tm:        tm,
		peerState: make(map[string]*peerTypingState),
	}
}

// 11. Send "typing" on FIRST keystroke immediately, then refresh every ~3s while typing continues
func (tc *TypingCoalescer) queueTyping(targetPeerID string, isTyping bool, diagnosticID string) {
	tc.mu.Lock()
	state, exists := tc.peerState[targetPeerID]
	if !exists {
		state = &peerTypingState{
			targetPeerID: targetPeerID,
		}
		tc.peerState[targetPeerID] = state
	}
	tc.mu.Unlock()

	state.mu.Lock()
	defer state.mu.Unlock()

	now := time.Now().UnixMilli()
	state.isTyping = isTyping

	if !isTyping {
		// Stopped typing: send immediately
		if state.timer != nil {
			state.timer.Stop()
			state.timer = nil
		}
		state.lastSentMs = now
		go func(pID string) {
			_, _ = tc.tm.SendMessageObserved("", pID, "false", "TYPING", diagnosticID)
		}(targetPeerID)
		return
	}

	// First keystroke: send immediately! Refresh every 3 seconds while typing continues.
	if now-state.lastSentMs >= 3000 || state.lastSentMs == 0 {
		state.lastSentMs = now
		go func(pID string) {
			_, _ = tc.tm.SendMessageObserved("", pID, "true", "TYPING", diagnosticID)
		}(targetPeerID)
	}
}

// -------------------------------------------------------------
// OutboxService: Background resilient sender for outgoing messages
// -------------------------------------------------------------

type OutboxService struct {
	store      *Store
	tcpService *TCPMessaging
	notifyCh   chan struct{}
	stopCh     chan struct{}
	mu         sync.Mutex
}

func newOutboxService(store *Store, tcpService *TCPMessaging) *OutboxService {
	obs := &OutboxService{
		store:      store,
		tcpService: tcpService,
		notifyCh:   make(chan struct{}, 1),
		stopCh:     make(chan struct{}),
	}
	go obs.loop()
	return obs
}

func (obs *OutboxService) Trigger() {
	select {
	case obs.notifyCh <- struct{}{}:
	default:
	}
}

func (obs *OutboxService) Stop() {
	select {
	case <-obs.stopCh:
	default:
		close(obs.stopCh)
	}
}

func (obs *OutboxService) loop() {
	ticker := time.NewTicker(400 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-obs.stopCh:
			return
		case <-ticker.C:
			obs.processOutbox()
		case <-obs.notifyCh:
			obs.processOutbox()
		}
	}
}

func (obs *OutboxService) processOutbox() {
	obs.mu.Lock()
	defer obs.mu.Unlock()

	now := time.Now().UnixMilli()
	var pending []*MessagePayload

	obs.store.mu.RLock()
	for _, msgs := range obs.store.messages {
		for _, m := range msgs {
			if m != nil && m.Outgoing && (m.Status == "SENDING" || m.Status == "PENDING") {
				pending = append(pending, m)
			}
		}
	}
	obs.store.mu.RUnlock()

	for _, m := range pending {
		// Requirement 1c: After 2 minutes, mark failed and keep it for manual retry
		if m.CreatedAt > 0 && now-m.CreatedAt > 2*60*1000 {
			m.Status = "FAILED"
			m.ErrorMessage = "Couldn't reach peer after 2 minutes of retries."
			obs.store.updateMessage(m)
			obs.store.wsHub.broadcastTopic("/topic/messages", m)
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
		obs.store.mu.RLock()
		peer, exists := obs.store.peers[targetPeerID]
		if !exists {
			cleanIP := strings.Split(targetPeerID, ":")[0]
			for _, p := range obs.store.peers {
				if p.IPAddress == cleanIP {
					peer = p
					exists = true
					break
				}
			}
		}
		isOnline := exists && peer != nil && peer.Status == "ONLINE"
		obs.store.mu.RUnlock()

		if !isOnline {
			// Delay check while peer is offline
			m.NextRetryTime = now + 4000
			obs.store.updateMessage(m)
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

		err := obs.tcpService.attemptDirectSend(m)
		if err == nil {
			m.Status = "DELIVERED"
			m.ErrorMessage = ""
			obs.store.updateMessage(m)
			obs.store.wsHub.broadcastTopic("/topic/messages", m)
			log.Printf("[Outbox] Message %s delivered to %s on attempt %d", m.ID, targetPeerID, m.AttemptCount)
		} else {
			m.ErrorMessage = err.Error()
			obs.store.updateMessage(m)
			if strings.Contains(err.Error(), "refused") || strings.Contains(err.Error(), "timeout") {
				obs.store.setPeerOffline(targetPeerID)
			}
		}
	}
}

type TCPMessaging struct {
	cfg             Config
	store           *Store
	listener        net.Listener
	stopChan        chan struct{}
	peerDispatcher  *PeerDispatcher
	typingCoalescer *TypingCoalescer
	pool            *PeerConnectionPool
	dedup           *Deduplicator
	outbox          *OutboxService
}

func newTCPMessaging(cfg Config, store *Store) *TCPMessaging {
	tm := &TCPMessaging{
		cfg:      cfg,
		store:    store,
		stopChan: make(chan struct{}),
		dedup:    newDeduplicator(1000), // Keep last 1,000 IDs per peer (Requirement 2c)
	}
	tm.pool = newPeerConnectionPool(tm)
	tm.peerDispatcher = newPeerDispatcher(tm)
	tm.typingCoalescer = newTypingCoalescer(tm)
	store.tcpService = tm
	tm.outbox = newOutboxService(store, tm)
	store.outbox = tm.outbox
	return tm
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
	if t.outbox != nil {
		t.outbox.Stop()
	}
	if t.listener != nil {
		_ = t.listener.Close()
	}
	if t.pool != nil {
		close(t.pool.stopCh)
		t.pool.ResetAll()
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
			trace = t.store.diagnostics.begin(id, kind, "receiver", "TCP", tcpRemoteIPv4(conn))
			trace.mark("read", fmt.Sprintf("blocking read wait %.3fms includes idle time; NOT wire latency", float64(readDone.Sub(readStarted).Microseconds())/1000))
			trace.socketAddresses(conn)
			trace.mark("parsed", fmt.Sprintf("JSON parse %.3fms", float64(time.Since(readDone).Microseconds())/1000))
		}
		remoteIP := tcpRemoteIPv4(conn)
		self := t.store.getSelfPeer()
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
				t.registerTCPPeer(remoteIP, msg.DisplayName)
			}()
			continue
		}

		if msgType == "READ_RECEIPT" {
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, _ = conn.Write([]byte("{\"status\":\"OK\"}\n"))
			go func() {
				t.registerTCPPeer(remoteIP, msg.From)
				t.store.markRead(msg.From)
			}()
			continue
		}

		if msgType == "TYPING" {
			_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
			_, ackErr := conn.Write([]byte("{\"status\":\"OK\"}\n"))
			trace.failure(ackErr)
			trace.mark("ack_write_completed", "typing ACK preserves current behavior")
			if ackErr == nil {
				trace.mark("ack_sent", "typing ACK")
			}
			trace.mark("storage_not_applicable", "typing is never persisted")
			go func() {
				canonicalPeerID := t.registerTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.cfg.TCPPort)
				}
				t.store.wsHub.broadcastTopic("/topic/typing", map[string]interface{}{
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
				canonicalPeerID := t.registerTCPPeer(remoteIP, msg.From)
				if canonicalPeerID == "" {
					canonicalPeerID = remoteIP
				}
				t.store.clearMessages(canonicalPeerID)
			}()
			continue
		}

		// Requirement 7a: Receiver sends the ACK right after parsing, BEFORE any disk write or UI push!
		_ = conn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
		_, ackErr := conn.Write([]byte("{\"status\":\"DELIVERED\"}\n"))
		trace.failure(ackErr)
		trace.mark("ack_write_completed", "before dedup, memory storage, disk and WebSocket")
		if ackErr == nil {
			trace.mark("ack_sent", "before dedup, memory storage, disk and WebSocket")
		}

		// Requirement 2c: Deduplication check: ignore duplicates (keep last N IDs per peer)
		if t.dedup.MarkSeen(msg.ID) {
			trace.mark("duplicate_dropped", "ACK was still sent")
			log.Printf("[DEDUP] Duplicate message ignored: id=%s from=%s seq=%d", msg.ID, msg.From, msg.Seq)
			continue
		}

		// Process message asynchronously
		go func(m MessagePayload) {
			trace.mark("receiver_worker_started", "goroutine scheduled after ACK")
			canonicalPeerID := t.registerTCPPeer(remoteIP, m.From)
			trace.mark("peer_registration_completed", "includes local interface/self checks and store lock")
			if canonicalPeerID == "" {
				canonicalPeerID = fmt.Sprintf("%s:%d", remoteIP, t.cfg.TCPPort)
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

			t.store.addMessage(canonicalPeerID, &m)
			t.store.wsHub.broadcastTopic("/topic/peers", t.store.getAllPeers())
		}(msg)
	}
}

func (t *TCPMessaging) Prewarm(targetPeerID string) {
	peer, targetAddr, err := t.resolveTargetPeer(targetPeerID)
	if err == nil && peer != nil {
		t.pool.Prewarm(targetPeerID, targetAddr)
	}
}

func (t *TCPMessaging) resolveTargetPeer(targetPeerID string) (*Peer, string, error) {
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
	trace := t.store.diagnostics.begin(diagnosticID, kind, "sender", "TCP", targetPeerID)
	if len(acceptedAt) > 0 {
		trace.mu.Lock()
		trace.start = acceptedAt[0]
		trace.last = acceptedAt[0]
		trace.mu.Unlock()
	}
	trace.mark("backend_accepted", "HTTP entry -> decoded request when invoked from HTTP; otherwise SendMessage entry")
	tRestRecv := time.Now()

	// Direct or typing: bypass queue if typing (Requirement 11)
	if msgType == "TYPING" {
		return t.sendDirect(msgID, targetPeerID, body, msgType, tRestRecv, trace)
	}

	// Dispatch through per-peer sequential queue
	ch := t.peerDispatcher.getOrCreatePeerChan(targetPeerID)
	resultCh := make(chan *SendMessageResult, 1)
	task := &OutboundTask{
		trace:        trace,
		msgID:        msgID,
		targetPeerID: targetPeerID,
		body:         body,
		msgType:      msgType,
		tRestRecv:    tRestRecv,
		resultCh:     resultCh,
	}

	trace.mark("queue_wait_started", "per-peer dispatcher capacity 64")
	select {
	case ch <- task:
		trace.mark("queued", "waiting for sequential peer worker")
		res := <-resultCh
		return res.msg, res.err
	case <-time.After(4 * time.Second):
		return nil, fmt.Errorf("outbound queue for peer %s is saturated", targetPeerID)
	}
}

func (t *TCPMessaging) sendOnPooledConn(pc *PooledConn, payloadBytes []byte, trace *DiagnosticTrace) (bool, error) {
	trace.mark("connection_lock_wait", "shared with heartbeat and typing")
	pc.mu.Lock()
	trace.mark("connection_lock_acquired", "write + ACK use one 2500ms deadline")
	defer pc.mu.Unlock()

	if !pc.isAlive || pc.conn == nil {
		return false, fmt.Errorf("connection is closed")
	}

	// Requirement 2a: 2-3 second write+ACK deadline
	deadline := time.Now().Add(2500 * time.Millisecond)
	_ = pc.conn.SetWriteDeadline(deadline)
	_ = pc.conn.SetReadDeadline(deadline)

	if _, err := pc.conn.Write(payloadBytes); err != nil {
		pc.isAlive = false
		_ = pc.conn.Close()
		return false, err
	}

	trace.mark("written", "pooled connection")
	ackBytes, err := pc.reader.ReadBytes('\n')
	trace.failure(err)
	trace.mark("ack_wait_completed", "pooled ACK read returned")
	if err != nil || len(ackBytes) == 0 {
		pc.isAlive = false
		_ = pc.conn.Close()
		return false, fmt.Errorf("read ACK failed: %w", err)
	}

	trace.mark("ack_received", "current protocol accepts any non-empty ACK line")
	pc.lastUsedAt = time.Now()
	return true, nil
}

func (t *TCPMessaging) sendTypingDirect(targetAddr string, payloadBytes []byte, msg *MessagePayload) (*MessagePayload, error) {
	trace := t.store.diagnostics.traceFor(msg)
	trace.attempt(targetAddr, false)
	trace.mark("dial_or_reuse_started", "typing bypasses dispatcher, shares pooled lock")
	dialStarted := time.Now()
	pc, err := t.pool.GetOrCreate("", targetAddr)
	trace.failure(err)
	trace.mark("dial_or_reuse_completed", "")
	if err == nil && pc != nil {
		trace.connection(pc, pc.createdAt.Before(dialStarted))
		trace.mark("connection_lock_wait", "typing shares heartbeat/message lock")
		pc.mu.Lock()
		trace.mark("connection_lock_acquired", "")
		if pc.isAlive && pc.conn != nil {
			_ = pc.conn.SetWriteDeadline(time.Now().Add(500 * time.Millisecond))
			_, wErr := pc.conn.Write(payloadBytes)
			pc.mu.Unlock()
			trace.failure(wErr)
			trace.mark("write_completed", "typing; ACK is NOT read by current sender")
			if wErr == nil {
				trace.mark("written", "typing; no ACK read")
			}
			if wErr == nil {
				return msg, nil
			}
		} else {
			pc.mu.Unlock()
		}
	}

	trace.attempt(targetAddr, true)
	trace.mark("typing_fallback_scheduled", "800ms dial in goroutine")
	// Fallback lightweight one-shot for typing
	go func() {
		conn, dErr := net.DialTimeout("tcp", targetAddr, 800*time.Millisecond)
		trace.failure(dErr)
		trace.mark("typing_fallback_dial_completed", "")
		if dErr == nil {
			defer conn.Close()
			_ = conn.SetWriteDeadline(time.Now().Add(500 * time.Millisecond))
			_, writeErr := conn.Write(payloadBytes)
			trace.failure(writeErr)
			trace.socketAddresses(conn)
			trace.mark("write_completed", "typing fallback; no ACK read")
			if writeErr == nil {
				trace.mark("written", "typing fallback")
			}
		}
	}()
	return msg, nil
}

func (t *TCPMessaging) attemptDirectSend(msg *MessagePayload) error {
	id := msg.DiagnosticID
	if id == "" {
		id = msg.ID
	}
	trace := t.store.diagnostics.begin(id, "message", "sender", "TCP", msg.TargetPeerID)
	trace.mark("outbox_attempt", "background retry")
	return t.attemptDirectSendObserved(msg, trace)
}

func (t *TCPMessaging) attemptDirectSendObserved(msg *MessagePayload, trace *DiagnosticTrace) (resultErr error) {
	defer func() { trace.failure(resultErr) }()
	targetPeerID := msg.TargetPeerID
	if targetPeerID == "" {
		targetPeerID = msg.To
	}
	_, targetAddr, err := t.resolveTargetPeer(targetPeerID)
	if err != nil {
		return err
	}

	payloadBytes, err := json.Marshal(msg)
	if err != nil {
		return err
	}
	payloadBytes = append(payloadBytes, '\n')

	trace.attempt(targetAddr, false)
	trace.mark("dial_or_reuse_started", "pool dial timeout 2000ms")
	dialStarted := time.Now()
	// 1. Attempt send over pooled persistent connection
	pooledConn, poolErr := t.pool.GetOrCreate(targetPeerID, targetAddr)
	trace.failure(poolErr)
	trace.mark("dial_or_reuse_completed", "")
	if poolErr == nil && pooledConn != nil {
		trace.connection(pooledConn, pooledConn.createdAt.Before(dialStarted))
		ackReceived, sendErr := t.sendOnPooledConn(pooledConn, payloadBytes, trace)
		trace.failure(sendErr)
		if ackReceived && sendErr == nil {
			return nil
		}
	}

	trace.attempt(targetAddr, true)
	trace.mark("fresh_retry_started", "remove stale connection then dial with 1500ms timeout")
	// 2. Retry on fresh connection
	t.pool.Remove(targetAddr)
	t.pool.retriesPerformed.Add(1)

	freshConn, freshReader, dialErr := t.pool.dialTCP(targetAddr, 1500*time.Millisecond)
	if dialErr != nil {
		return dialErr
	}
	trace.mark("fresh_dial_completed", "")
	defer freshConn.Close()

	_ = freshConn.SetWriteDeadline(time.Now().Add(2500 * time.Millisecond))
	_ = freshConn.SetReadDeadline(time.Now().Add(2500 * time.Millisecond))

	if _, wErr := freshConn.Write(payloadBytes); wErr != nil {
		return wErr
	}

	trace.mark("written", "fresh retry connection")
	ackBytes, rErr := freshReader.ReadBytes('\n')
	trace.failure(rErr)
	trace.mark("ack_wait_completed", "fresh retry ACK read returned")
	if rErr != nil || len(ackBytes) == 0 {
		return fmt.Errorf("peer at %s did not ACK", targetAddr)
	}

	trace.mark("ack_received", "fresh retry; any non-empty line accepted")
	// Fresh retry succeeded! Adopt connection into pool
	newPooled := &PooledConn{
		peerID:          targetPeerID,
		targetAddr:      targetAddr,
		conn:            freshConn,
		reader:          freshReader,
		createdAt:       time.Now(),
		lastUsedAt:      time.Now(),
		lastHeartbeatAt: time.Now(),
		isAlive:         true,
	}
	trace.connection(newPooled, false)
	trace.mark("fresh_connection_metadata", "local and remote socket addresses recorded")
	t.pool.mu.Lock()
	t.pool.conns[targetAddr] = newPooled
	t.pool.conns[targetPeerID] = newPooled
	t.pool.mu.Unlock()

	return nil
}

func (t *TCPMessaging) sendDirect(msgID, targetPeerID, body, msgType string, tRestRecv time.Time, trace *DiagnosticTrace) (*MessagePayload, error) {
	peer, targetAddr, err := t.resolveTargetPeer(targetPeerID)
	if err != nil {
		return nil, err
	}

	self := t.store.getSelfPeer()
	selfPeerID := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	canonicalID := strings.TrimSpace(msgID)
	if canonicalID == "" {
		canonicalID = fmt.Sprintf("msg-%d-%d", time.Now().UnixNano(), time.Now().UnixNano()%10000)
	}

	// Requirement 9: Sequence number allocated from Store
	var seq uint64
	if msgType != "TYPING" && msgType != "PING" {
		seq = t.store.getNextSeq(targetPeerID)
	}

	now := time.Now().UnixMilli()
	trace.mark("dequeued", "worker started, resolving target and constructing payload")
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
		t.store.addMessage(targetPeerID, msg)
	}

	if msgType == "TYPING" {
		payloadBytes, _ := json.Marshal(msg)
		payloadBytes = append(payloadBytes, '\n')
		return t.sendTypingDirect(targetAddr, payloadBytes, msg)
	}

	// 1. Attempt immediate delivery
	tDialStart := time.Now()
	directErr := t.attemptDirectSendObserved(msg, trace)
	tAckDone := time.Now()

	if directErr == nil {
		msg.Status = "DELIVERED"
		msg.ErrorMessage = ""
		t.store.updateMessage(msg)
		t.store.wsHub.broadcastTopic("/topic/messages", msg)

		totalMs := tAckDone.Sub(tRestRecv).Milliseconds()
		log.Printf("[HOP-TIMING][SENDER] msg=%s seq=%d total=%dms status=%s", msg.ID, msg.Seq, totalMs, msg.Status)

		t.store.recordHopTiming(HopTimings{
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
	t.store.updateMessage(msg)
	t.store.wsHub.broadcastTopic("/topic/messages", msg)
	if t.store.outbox != nil {
		t.store.outbox.Trigger()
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
// WebSocket Hub with Non-Blocking Per-Client Buffers & STOMP Support
// -------------------------------------------------------------

type WSClient struct {
	hub        *WSHub
	conn       net.Conn
	bufrw      *bufio.ReadWriter
	sendCh     chan wsDiagnosticFrame
	subsMu     sync.RWMutex
	subs       map[string]bool
	remoteAddr string
	closed     atomic.Bool
}

func (c *WSClient) writePump() {
	ticker := time.NewTicker(10 * time.Second)
	defer func() {
		ticker.Stop()
		c.Close()
	}()

	for {
		select {
		case msg, ok := <-c.sendCh:
			if !ok {
				return
			}
			_ = c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := writeWSFrame(c.conn, msg.data); err != nil {
				msg.trace.failure(err)
				return
			}
			msg.trace.mark("websocket_written", c.remoteAddr)
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if err := writeWSFrame(c.conn, []byte("\n")); err != nil {
				return
			}
		}
	}
}

func (c *WSClient) readPump() {
	defer c.Close()

	for {
		frame, err := readWSFrame(c.bufrw.Reader)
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
			case c.sendCh <- wsDiagnosticFrame{data: reply}:
			default:
			}
		} else if cmd == "SUBSCRIBE" {
			for _, l := range lines[1:] {
				if strings.HasPrefix(l, "destination:") {
					dest := strings.TrimSpace(strings.TrimPrefix(l, "destination:"))
					c.subsMu.Lock()
					c.subs[dest] = true
					c.subsMu.Unlock()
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
					c.hub.broadcastTopic(dest, payload)
				} else {
					c.hub.broadcastTopic(dest, body)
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
				c.hub.broadcastTopic(dest, payload)
			}
		}
	}
}

func (c *WSClient) Close() {
	if c.closed.CompareAndSwap(false, true) {
		select {
		case c.hub.unregister <- c:
		default:
		}
		close(c.sendCh)
		_ = c.conn.Close()
	}
}

type WSHub struct {
	diagnostics *DiagnosticLog
	mu          sync.RWMutex
	clients     map[*WSClient]bool
	register    chan *WSClient
	unregister  chan *WSClient
	broadcastCh chan topicMsg
}

type topicMsg struct {
	destination string
	payload     interface{}
}

func newWSHub() *WSHub {
	h := &WSHub{
		clients:     make(map[*WSClient]bool),
		register:    make(chan *WSClient, 64),
		unregister:  make(chan *WSClient, 64),
		broadcastCh: make(chan topicMsg, 512),
	}
	go h.run()
	return h
}

func (h *WSHub) run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()

		case client := <-h.unregister:
			h.mu.Lock()
			delete(h.clients, client)
			h.mu.Unlock()

		case msg := <-h.broadcastCh:
			var trace *DiagnosticTrace
			if h.diagnostics != nil {
				trace = h.diagnostics.traceFor(msg.payload)
			}
			trace.mark("websocket_hub_dequeued", msg.destination)
			jsonBytes, err := json.Marshal(msg.payload)
			if err != nil {
				continue
			}
			stompFrame := []byte(fmt.Sprintf("MESSAGE\ndestination:%s\n\n%s\x00", msg.destination, string(jsonBytes)))

			h.mu.RLock()
			for client := range h.clients {
				client.subsMu.RLock()
				isSub := client.subs[msg.destination] || len(client.subs) == 0
				client.subsMu.RUnlock()

				if isSub {
					select {
					case client.sendCh <- wsDiagnosticFrame{data: stompFrame, trace: trace}:
						trace.mark("websocket_client_queued", client.remoteAddr)
					default:
						log.Printf("[WSHub] Dropping slow client %s: buffer full", client.remoteAddr)
						go client.Close()
					}
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *WSHub) broadcastTopic(dest string, payload interface{}) {
	var trace *DiagnosticTrace
	if h.diagnostics != nil {
		trace = h.diagnostics.traceFor(payload)
	}
	trace.mark("websocket_enqueue_attempt", dest)
	select {
	case h.broadcastCh <- topicMsg{destination: dest, payload: payload}:
		trace.mark("websocket_enqueued", dest)
	default:
		trace.mark("websocket_dropped", "hub buffer 512 full")
	}
}

func (h *WSHub) getConnectedClientsCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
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
		hub:        h,
		conn:       conn,
		bufrw:      bufrw,
		sendCh:     make(chan wsDiagnosticFrame, 256),
		subs:       make(map[string]bool),
		remoteAddr: conn.RemoteAddr().String(),
	}

	h.register <- client

	go client.writePump()
	go client.readPump()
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

	httpPort := 8085
	if p := os.Getenv("HTTP_PORT"); p != "" {
		if val, err := strconv.Atoi(p); err == nil && val > 0 {
			httpPort = val
		}
	} else if p := os.Getenv("BACKEND_PORT"); p != "" {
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
				store.updateActiveIP(currentIP)
				udpService.broadcastPresence("HELLO")
				go udpService.triggerSubnetSweep()
			}
		}
	}()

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

	mux.HandleFunc("/api/diagnostics/events", store.diagnostics.observe)
	mux.HandleFunc("/api/diagnostics/timings", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"eventTimelines": store.diagnostics.snapshot(), "clientObservations": store.diagnostics.clientSnapshot(), "note": "independent of store and connection-pool locks"})
	})

	// /api/health
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":    "UP",
			"appName":   applicationName(),
			"timestamp": time.Now().UnixMilli(),
			"port":      cfg.HTTPPort,
		})
	})

	// /api/metrics/memory
	mux.HandleFunc("/api/metrics/memory", func(w http.ResponseWriter, r *http.Request) {
		var m runtime.MemStats
		runtime.ReadMemStats(&m)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"allocMB":      float64(m.Alloc) / (1024 * 1024),
			"totalAllocMB": float64(m.TotalAlloc) / (1024 * 1024),
			"sysMB":        float64(m.Sys) / (1024 * 1024),
			"numGC":        m.NumGC,
			"goroutines":   runtime.NumGoroutine(),
			"timestamp":    time.Now().UnixMilli(),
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
		udpService.sendDirectPresence(req.IPAddress, "HELLO")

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
		acceptedAt := time.Now()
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
		msg, err := tcpService.SendMessageObserved(req.ID, req.TargetPeerID, req.Body, req.Type, req.DiagnosticID, acceptedAt)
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
		acceptedAt := time.Now()
		path := strings.TrimPrefix(r.URL.Path, "/api/messages/")
		if path == "typing" {
			if r.Method != http.MethodPost {
				http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
				return
			}
			var req struct {
				DiagnosticID string `json:"diagnosticId"`
				TargetPeerID string `json:"targetPeerId"`
				IsTyping     bool   `json:"isTyping"`
			}
			if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
				http.Error(w, err.Error(), http.StatusBadRequest)
				return
			}
			trace := store.diagnostics.begin(req.DiagnosticID, "typing", "sender", "UDP", req.TargetPeerID)
			trace.mu.Lock()
			trace.start = acceptedAt
			trace.last = acceptedAt
			trace.mu.Unlock()
			trace.mark("backend_accepted", "typing HTTP entry -> request decoded")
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
				udpService.sendDirectTyping(targetIP, req.IsTyping, req.TargetPeerID, trace)

				// 2. Coalesced TCP typing sender (at most 1 every ~2s, 1s timeout)
				tcpService.typingCoalescer.queueTyping(req.TargetPeerID, req.IsTyping, trace.EventID)
				trace.mark("tcp_coalescer_submitted", "first/stopped immediate, continuing starts may be suppressed by existing rate limit")
			}

			trace.mark("typing_http_completed", "UDP attempt and TCP coalescer submission returned")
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

		if r.Method == http.MethodDelete {
			peerID := path
			scope := r.URL.Query().Get("scope")
			store.clearMessages(peerID)
			if scope == "everyone" {
				go func() {
					_, _ = tcpService.SendMessage("", peerID, "clear", "CLEAR_CHAT")
				}()
			}
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true, "scope": scope, "peerId": peerID})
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

	// /api/peers/prewarm: Requirement 4 - Pre-warm TCP connection to a peer
	mux.HandleFunc("/api/peers/prewarm", func(w http.ResponseWriter, r *http.Request) {
		peerID := r.URL.Query().Get("peerId")
		if peerID == "" && r.Method == http.MethodPost {
			var body struct {
				PeerID string `json:"peerId"`
			}
			_ = json.NewDecoder(r.Body).Decode(&body)
			peerID = body.PeerID
		}
		if peerID != "" {
			tcpService.Prewarm(peerID)
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "peerId": peerID})
	})

	// /api/connections/reset: Requirement 3c - Reset connections on system resume or network change
	mux.HandleFunc("/api/connections/reset", func(w http.ResponseWriter, r *http.Request) {
		tcpService.pool.ResetAll()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "reset": true})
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

		udpService.telemetryMu.RLock()
		lastRecvIP := udpService.lastRecvIP
		lastRecvType := udpService.lastRecvType
		lastSentTarget := udpService.lastSentTarget
		distinctCount := len(udpService.distinctSourceIPs)
		udpService.telemetryMu.RUnlock()

		if lastRecvIP == "" {
			lastRecvIP = "None"
		}
		if lastRecvType == "" {
			lastRecvType = "None"
		}
		if lastSentTarget == "" {
			lastSentTarget = fmt.Sprintf("255.255.255.255:%d", cfg.DiscoveryPort)
		}

		var broadcastInterfaceName string
		for _, ad := range adapters {
			if ipVal, ok := ad["ip"].(string); ok && ipVal == self.IPAddress {
				if nVal, ok := ad["name"].(string); ok && nVal != "" {
					broadcastInterfaceName = nVal
					break
				}
			}
		}
		if broadcastInterfaceName == "" {
			broadcastInterfaceName = self.Hostname
		}

		packetsSent := udpService.packetsSent.Load()
		packetsRecv := udpService.packetsRecv.Load()
		bindFailed := udpService.bindFailed.Load()
		uptimeSeconds := int64(time.Since(time.UnixMilli(udpService.startTimeMs)).Seconds())

		lastHop := store.getLastHop()
		var lastRTT int64
		if lastHop != nil {
			lastRTT = lastHop.RoundTripMs
		}

		// Connection Pool Statistics (Requirement 13)
		poolCount := tcpService.pool.Count()
		poolStats := tcpService.pool.GetStats()
		retriesCount := tcpService.pool.retriesPerformed.Load()

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{
			"status":                  "UP",
			"engine":                  "Go-P2P-Native",
			"backendReachable":        true,
			"activeIp":                self.IPAddress,
			"autoDetectedIp":          self.AutoDetectedIP,
			"manualIpOverride":        self.ManualIPOverride,
			"hostname":                self.Hostname,
			"resolvedViaNetworkUtils": self.IPAddress,
			"osName":                  runtime.GOOS,
			"osVersion":               "1.0",
			"osArch":                  runtime.GOARCH,
			"self":                    self,
			"onlinePeersCount":        len(onlinePeers),
			"allPeersCount":           len(store.getAllPeers()),
			"peersFound":              len(store.getAllPeers()),
			"discoveryPort":           cfg.DiscoveryPort,
			"tcpPort":                 cfg.TCPPort,
			"httpPort":                cfg.HTTPPort,
			"udpBound":                !bindFailed && udpService.conn != nil,
			"tcpBound":                tcpService.listener != nil,
			"bindFailed":              bindFailed,
			"uptimeSeconds":           uptimeSeconds,
			"packetsSent":             packetsSent,
			"packetsRecv":             packetsRecv,
			"lastRecvTime":            lastRecvStr,
			"lastRecvIP":              lastRecvIP,
			"lastRecvType":            lastRecvType,
			"lastSentTime":            lastSentStr,
			"lastSentTarget":          lastSentTarget,
			"distinctSourceIPsCount":  distinctCount,
			"broadcastIP":             self.IPAddress,
			"broadcastInterface":      broadcastInterfaceName,
			"interfaceName":           broadcastInterfaceName,
			"ipAddress":               self.IPAddress,
			"lastDiscoveryPacketSent": lastSentStr,
			"lastDiscoveryPacketRecv": lastRecvStr,
			"lastSentEpochMs":         lastSentMs,
			"lastRecvEpochMs":         lastRecvMs,
			"appearOffline":           udpService.IsAppearOffline(),
			"wsConnectedClients":      wsHub.getConnectedClientsCount(),
			"wsConnected":             wsHub.getConnectedClientsCount() > 0,
			"lastEventReceivedTime":   lastRecvStr,
			"lastMessageRoundTripMs":  lastRTT,
			"lastHopTiming":           lastHop,
			"recentHopTimings":        store.getRecentHops(),
			"eventTimelines":          store.diagnostics.snapshotWithInterfaces(adapters),
			"clientObservations":      store.diagnostics.clientSnapshot(),
			"measurementNotes":        []string{"Durations use local monotonic clocks", "Cross-process/PC one-way transit is NOT VERIFIED; correlate by eventId", "stored_in_memory is not disk durability", "notification shown requires Electron show event; OS visual display NOT VERIFIED"},
			"pooledConnectionsCount":  poolCount,
			"pooledConnections":       poolStats,
			"retriesPerformed":        retriesCount,
			"timestamp":               time.Now().UnixMilli(),
			"adapters":                adapters,
		})
	})

	listener, err := net.Listen("tcp", fmt.Sprintf("0.0.0.0:%d", cfg.HTTPPort))
	if err != nil {
		log.Fatalf("[Go-Backend] Failed to bind HTTP server port %d: %v. Another process is already occupying this port.", cfg.HTTPPort, err)
	}

	server := &http.Server{
		Handler:           corsMiddleware(mux),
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
