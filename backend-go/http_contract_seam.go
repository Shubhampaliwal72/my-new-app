package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"runtime"
	"strconv"
	"strings"
	"time"
)

// newHTTPHandler exposes the existing route closures unchanged for contract tests.
func newHTTPHandler(cfg Config, store *Store, udpService *UDPDiscovery, tcpService *TCPMessaging, wsHub *WSHub) http.Handler {
	// Setup HTTP REST mux
	mux := http.NewServeMux()

	// WebSocket endpoint
	mux.HandleFunc("/ws-messenger", wsHub.HandleWebSocket)
	mux.HandleFunc("/ws", wsHub.HandleWebSocket)

	mux.HandleFunc("/api/diagnostics/events", diagnosticForStore(store).Observe)
	mux.HandleFunc("/api/diagnostics/timings", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"eventTimelines": diagnosticForStore(store).Snapshot(), "clientObservations": diagnosticForStore(store).ClientSnapshot(), "note": "independent of store and connection-pool locks"})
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
		_ = json.NewEncoder(w).Encode(store.GetAllPeers())
	})
	mux.HandleFunc("/api/peers/all", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.GetAllPeers())
	})
	mux.HandleFunc("/api/peers/online", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.GetOnlinePeers())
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
		store.UpsertPeer(peer)
		udpService.SendDirectPresence(req.IPAddress, "HELLO")

		go func() {
			self := store.GetSelfPeer()
			if ok, name := tcpPingPeer(req.IPAddress, req.TCPPort, 1500*time.Millisecond, self, store.InstanceID); ok {
				store.Mu.Lock()
				if p, ok := store.Peers[peerID]; ok {
					p.Status = "ONLINE"
					p.LastSeenEpochMs = time.Now().UnixMilli()
					if name != "" {
						p.DisplayName = name
					}
				}
				store.Mu.Unlock()
				store.WSHub.BroadcastTopic("/topic/peers", store.GetAllPeers())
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
		udpService.SendDirectPresence(targetIP, "PING")

		// 2. TCP PING handshake (registers us on the remote peer as well)
		reachable := false
		var dialError error
		startTime := time.Now()
		self := store.GetSelfPeer()
		ok, _ := tcpPingPeer(targetIP, targetPort, 2500*time.Millisecond, self, store.InstanceID)
		latencyMs := time.Since(startTime).Milliseconds()
		if ok {
			reachable = true
			store.Mu.Lock()
			peerKey := fmt.Sprintf("%s:%d", targetIP, targetPort)
			if p, ok := store.Peers[peerKey]; ok {
				p.Status = "ONLINE"
				p.LastSeenEpochMs = time.Now().UnixMilli()
			}
			store.Mu.Unlock()
			store.WSHub.BroadcastTopic("/topic/peers", store.GetAllPeers())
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
			udpService.BroadcastPresence("ONLINE")
			udpService.TriggerSubnetSweep()
		}()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.GetSelfPeer())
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
				store.Mu.Lock()
				if req.DisplayName != "" {
					store.Profile.DisplayName = req.DisplayName
				}
				if req.ManualIPOverride != nil {
					store.Profile.ManualIPOverride = *req.ManualIPOverride
				}
				store.Mu.Unlock()
				store.SaveToDisk()
				udpService.BroadcastPresence("ONLINE")
			}
		}
		_ = json.NewEncoder(w).Encode(store.GetSelfPeer())
	})

	// /api/profile/refresh
	mux.HandleFunc("/api/profile/refresh", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(store.GetSelfPeer())
	})

	// /api/network/refresh
	mux.HandleFunc("/api/network/refresh", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost || r.URL.Query().Get("force") == "true" {
			newIP := resolveLocalIPv4()
			store.UpdateActiveIP(newIP)
			go udpService.TriggerSubnetSweep()
		}

		self := store.GetSelfPeer()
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
		self := store.GetSelfPeer()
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
			trace := diagnosticForStore(store).Begin(req.DiagnosticID, "typing", "sender", "UDP", req.TargetPeerID)
			trace.Mu.Lock()
			trace.Start = acceptedAt
			trace.Last = acceptedAt
			trace.Mu.Unlock()
			trace.Mark("backend_accepted", "typing HTTP entry -> request decoded")
			self := store.GetSelfPeer()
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
			wsHub.BroadcastTopic("/topic/typing", payload)

			if req.TargetPeerID != "" && req.TargetPeerID != "self-station" {
				targetIP := req.TargetPeerID
				if strings.Contains(targetIP, ":") {
					targetIP = strings.Split(targetIP, ":")[0]
				} else {
					store.Mu.RLock()
					if p, ok := store.Peers[req.TargetPeerID]; ok && p != nil {
						targetIP = p.IPAddress
					}
					store.Mu.RUnlock()
				}

				// 1. Ultra-fast direct UDP typing packet (< 1ms latency across LAN)
				udpService.SendDirectTyping(targetIP, req.IsTyping, req.TargetPeerID, trace)

				// 2. Coalesced TCP typing sender (at most 1 every ~2s, 1s timeout)
				tcpService.TypingCoalescer.QueueTyping(req.TargetPeerID, req.IsTyping, trace.EventID)
				trace.Mark("tcp_coalescer_submitted", "first/stopped immediate, continuing starts may be suppressed by existing rate limit")
			}

			trace.Mark("typing_http_completed", "UDP attempt and TCP coalescer submission returned")
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"success": true})
			return
		}

		if strings.HasSuffix(path, "/read") {
			peerID := strings.TrimSuffix(path, "/read")
			store.MarkRead(peerID)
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
			store.ClearMessages(peerID)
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
		msgs := store.GetMessages(peerID)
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
		tcpService.Pool.ResetAll()
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "reset": true})
	})

	// /api/diagnostics
	mux.HandleFunc("/api/diagnostics", func(w http.ResponseWriter, r *http.Request) {
		self := store.GetSelfPeer()
		onlinePeers := store.GetOnlinePeers()
		adapters := getAllAdapters()

		var lastSentStr, lastRecvStr string
		lastSentMs := udpService.LastSent.Load()
		if lastSentMs > 0 {
			lastSentStr = time.UnixMilli(lastSentMs).Format("15:04:05")
		} else {
			lastSentStr = "Never"
		}
		lastRecvMs := udpService.LastReceived.Load()
		if lastRecvMs > 0 {
			lastRecvStr = time.UnixMilli(lastRecvMs).Format("15:04:05")
		} else {
			lastRecvStr = "Waiting..."
		}

		udpService.TelemetryMu.RLock()
		lastRecvIP := udpService.LastRecvIP
		lastRecvType := udpService.LastRecvType
		lastSentTarget := udpService.LastSentTarget
		distinctCount := len(udpService.DistinctSourceIPs)
		udpService.TelemetryMu.RUnlock()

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

		packetsSent := udpService.PacketsSent.Load()
		packetsRecv := udpService.PacketsRecv.Load()
		bindFailed := udpService.BindFailed.Load()
		uptimeSeconds := int64(time.Since(time.UnixMilli(udpService.StartTimeMs)).Seconds())

		lastHop := store.GetLastHop()
		var lastRTT int64
		if lastHop != nil {
			lastRTT = lastHop.RoundTripMs
		}

		// Connection Pool Statistics (Requirement 13)
		poolCount := tcpService.Pool.Count()
		poolStats := tcpService.Pool.GetStats()
		retriesCount := tcpService.Pool.RetriesPerformed.Load()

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
			"allPeersCount":           len(store.GetAllPeers()),
			"peersFound":              len(store.GetAllPeers()),
			"discoveryPort":           cfg.DiscoveryPort,
			"tcpPort":                 cfg.TCPPort,
			"httpPort":                cfg.HTTPPort,
			"udpBound":                !bindFailed && udpService.Conn != nil,
			"tcpBound":                tcpService.Listener != nil,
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
			"wsConnectedClients":      wsHub.GetConnectedClientsCount(),
			"wsConnected":             wsHub.GetConnectedClientsCount() > 0,
			"lastEventReceivedTime":   lastRecvStr,
			"lastMessageRoundTripMs":  lastRTT,
			"lastHopTiming":           lastHop,
			"recentHopTimings":        store.GetRecentHops(),
			"eventTimelines":          diagnosticForStore(store).SnapshotWithInterfaces(adapters),
			"clientObservations":      diagnosticForStore(store).ClientSnapshot(),
			"measurementNotes":        []string{"Durations use local monotonic clocks", "Cross-process/PC one-way transit is NOT VERIFIED; correlate by eventId", "stored_in_memory is not disk durability", "notification shown requires Electron show event; OS visual display NOT VERIFIED"},
			"pooledConnectionsCount":  poolCount,
			"pooledConnections":       poolStats,
			"retriesPerformed":        retriesCount,
			"timestamp":               time.Now().UnixMilli(),
			"adapters":                adapters,
		})
	})

	return corsMiddleware(mux)
}
