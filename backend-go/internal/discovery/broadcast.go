package discovery

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"time"
)

func (strategy *BroadcastStrategy) run(packetType string) {
	u := strategy.Manager
	if u.Conn == nil {
		return
	}
	if (packetType == "ONLINE" || packetType == "HELLO") && u.AppearOffline.Load() {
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
func (s *BroadcastStrategy) Discover(ctx context.Context, request Request) *domain.Peer {
	s.run(request.PacketType)
	return nil
}
