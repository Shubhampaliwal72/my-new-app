package discovery

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"time"
)

func (u *Manager) SendDirectTyping(targetIP string, isTyping bool, targetPeerID string, trace *diagnostics.Trace) {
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
	packet := protocol.PresencePacket{
		DiagnosticID: trace.EventID,
		ID:           u.Store.View().InstanceID,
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
