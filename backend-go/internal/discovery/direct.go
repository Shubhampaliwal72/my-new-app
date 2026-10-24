package discovery

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"time"
)

func (u *Manager) SendDirectPresence(ip string, packetType string) {
	if u.Conn == nil || ip == "" {
		return
	}
	parsed := net.ParseIP(strings.TrimSpace(ip))
	if parsed == nil {
		return
	}

	self := u.Store.GetSelfPeer()
	packet := protocol.PresencePacket{
		ID:           u.Store.View().InstanceID,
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
