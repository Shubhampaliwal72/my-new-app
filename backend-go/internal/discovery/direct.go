package discovery

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/netinfo"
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
	packet := protocol.DirectPresence(self, u.Store.View().InstanceID, packetType)
	packet.DeviceID = self.DeviceID
	bytes, _ := json.Marshal(packet)

	now := time.Now().UnixMilli()
	u.LastSent.Store(now)
	u.PacketsSent.Add(1)

	targetAddr := fmt.Sprintf("%s:%d", ip, u.Cfg.DiscoveryPort)
	u.TelemetryMu.Lock()
	u.LastSentTarget = targetAddr
	u.TelemetryMu.Unlock()

	u.TelemetryMu.RLock()
	port := u.SourcePorts[ip]
	u.TelemetryMu.RUnlock()
	ports := netinfo.DiscoveryPorts(u.Cfg.DiscoveryPort)
	if port > 0 {
		ports = []int{port}
	}
	for _, destination := range ports {
		_, _ = u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: parsed, Port: destination})
	}
}
