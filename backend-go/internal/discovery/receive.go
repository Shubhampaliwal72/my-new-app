package discovery

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"log"
	"strings"
	"time"
)

func (u *Manager) HandleIncomingPacket(data []byte, senderIP string) {
	readAt := time.Now()
	now := time.Now().UnixMilli()
	u.PacketsRecv.Add(1)
	u.LastReceived.Store(now)

	var packet protocol.PresencePacket
	if err := json.Unmarshal(data, &packet); err != nil {
		return
	}

	peerIP := netinfo.PresenceSource(packet.AdvertisedIP, senderIP)

	// Strictly verify self: compare instance ID and local interface IPs (never filter by hostname alone!)
	if packet.ID == u.Store.View().InstanceID || u.Store.IsSelfPeer(peerIP, packet.TCPPort) || u.Store.IsSelfPeer(senderIP, packet.TCPPort) {
		return
	}

	normType := protocol.NormalizePresenceType(packet)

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
		u.Store.View().Mu.Lock()
		if p, ok := u.Store.View().Peers[peerID]; ok {
			p.Status = "ONLINE"
			p.LastSeenEpochMs = now
		}
		u.Store.View().Mu.Unlock()
		u.Publisher.BroadcastTopic("/topic/typing", map[string]interface{}{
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
		u.Store.View().Mu.Lock()
		if p, ok := u.Store.View().Peers[peerID]; ok {
			p.Status = "OFFLINE"
			p.LastSeenEpochMs = now
		}
		u.Store.View().Mu.Unlock()
		u.Publisher.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())
		return
	}

	// domain.Peer is ONLINE (learned from HELLO or REPLY)
	dispName := strings.TrimSpace(packet.DisplayName)
	if dispName == "" {
		dispName = strings.TrimSpace(packet.Hostname)
	}
	if dispName == "" {
		dispName = fmt.Sprintf("Peer (%s)", peerIP)
	}

	peer := &domain.Peer{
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
	u.Publisher.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())

	// Requirement 4: Pre-warm TCP connection in background when a peer is discovered
	if u.Prewarmer != nil {
		u.Prewarmer.Prewarm(peerID)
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
					_, _ = u.Prober.ProbeTCP(ip, port, 1500*time.Millisecond, self, u.Store.View().InstanceID)
				}(peerIP, peerPort)
			}
		}
	}
}
