package discovery

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/netinfo"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net"
	"strings"
	"time"
)

func (strategy *SweepStrategy) run() {
	u := strategy.Manager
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
	packet := protocol.PresencePacket{
		DeviceID:     self.DeviceID,
		ID:           u.Store.View().InstanceID,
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
		for _, port := range netinfo.DiscoveryPorts(u.Cfg.DiscoveryPort) {
			_, _ = u.Conn.WriteToUDP(bytes, &net.UDPAddr{IP: targetIP, Port: port})
		}

		if host > 40 && host%25 == 0 {
			time.Sleep(config.SweepDatagramPause)
		}
	}

	// Active TCP 8889 sweep: for environments where UDP broadcast is blocked by router isolation or firewall
	go func() {
		sem := make(chan struct{}, config.SweepConcurrency)
		for host := 1; host <= 254; host++ {
			if host == selfHost {
				continue
			}
			tIP := fmt.Sprintf("%d.%d.%d.%d", parsed[0], parsed[1], parsed[2], host)
			sem <- struct{}{}
			go func(ip string) {
				defer func() { <-sem }()
				ok, name := u.Prober.ProbeTCP(ip, u.Cfg.TCPPort, config.SweepProbeTimeout, self, u.Store.View().InstanceID)
				if !ok {
					return
				}
				display := name
				if display == "" {
					display = fmt.Sprintf("Peer (%s)", ip)
				}
				peerKey := fmt.Sprintf("%s:%d", ip, u.Cfg.TCPPort)
				u.Store.View().PeerMu.Lock()
				if existing, ok := u.Store.View().Peers[peerKey]; ok {
					existing.Status = "ONLINE"
					existing.LastSeenEpochMs = time.Now().UnixMilli()
					if name != "" {
						existing.DisplayName = name
					}
				} else {
					u.Store.View().Peers[peerKey] = &domain.Peer{
						ID:              peerKey,
						DisplayName:     display,
						IPAddress:       ip,
						TCPPort:         u.Cfg.TCPPort,
						Status:          "ONLINE",
						LastSeenEpochMs: time.Now().UnixMilli(),
					}
				}
				u.Store.View().PeerMu.Unlock()
				u.Publisher.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())
				u.SendDirectPresence(ip, "HELLO")
			}(tIP)
		}
	}()
}
func (s *SweepStrategy) Discover(ctx context.Context, request Request) *domain.Peer {
	s.run()
	return nil
}
