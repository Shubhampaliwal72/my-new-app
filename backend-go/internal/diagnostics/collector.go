package diagnostics

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"runtime"
	"time"
)

type PeerSource interface {
	GetSelfPeer() *domain.Peer
	GetOnlinePeers() []*domain.Peer
	GetAllPeers() []*domain.Peer
}
type HopSource interface {
	GetLastHop() *domain.HopTimings
	GetRecentHops() []domain.HopTimings
}
type StoreSource interface {
	PeerSource
	HopSource
}
type DiscoverySource interface {
	Telemetry() domain.DiscoveryTelemetry
}
type PoolSource interface {
	Count() int
	GetStats() []domain.ConnectionPoolStats
	RetryCount() int64
}
type TransportSource interface{ Bound() bool }
type HubSource interface{ GetConnectedClientsCount() int }
type Ports struct{ HTTPPort, TCPPort, DiscoveryPort int }
type Collector struct {
	Ports     Ports
	Store     StoreSource
	Discovery DiscoverySource
	Pool      PoolSource
	Transport TransportSource
	Hub       HubSource
	Log       *Log
	Adapters  func() []map[string]interface{}
}

func (c *Collector) Collect() map[string]interface{} {
	udp := c.Discovery.Telemetry()

	self := c.Store.GetSelfPeer()
	onlinePeers := c.Store.GetOnlinePeers()
	adapters := c.Adapters()

	var lastSentStr, lastRecvStr string
	lastSentMs := udp.LastSent
	if lastSentMs > 0 {
		lastSentStr = time.UnixMilli(lastSentMs).Format("15:04:05")
	} else {
		lastSentStr = "Never"
	}
	lastRecvMs := udp.LastReceived
	if lastRecvMs > 0 {
		lastRecvStr = time.UnixMilli(lastRecvMs).Format("15:04:05")
	} else {
		lastRecvStr = "Waiting..."
	}

	lastRecvIP := udp.LastRecvIP
	lastRecvType := udp.LastRecvType
	lastSentTarget := udp.LastSentTarget
	distinctCount := udp.DistinctCount

	if lastRecvIP == "" {
		lastRecvIP = "None"
	}
	if lastRecvType == "" {
		lastRecvType = "None"
	}
	if lastSentTarget == "" {
		lastSentTarget = fmt.Sprintf("255.255.255.255:%d", c.Ports.DiscoveryPort)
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

	packetsSent := udp.PacketsSent
	packetsRecv := udp.PacketsRecv
	bindFailed := udp.BindFailed
	uptimeSeconds := int64(time.Since(time.UnixMilli(udp.StartTimeMS)).Seconds())

	lastHop := c.Store.GetLastHop()
	var lastRTT int64
	if lastHop != nil {
		lastRTT = lastHop.RoundTripMs
	}

	// Connection Pool Statistics (Requirement 13)
	poolCount := c.Pool.Count()
	poolStats := c.Pool.GetStats()
	retriesCount := c.Pool.RetryCount()

	return map[string]interface{}{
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
		"allPeersCount":           len(c.Store.GetAllPeers()),
		"peersFound":              len(c.Store.GetAllPeers()),
		"discoveryPort":           c.Ports.DiscoveryPort,
		"tcpPort":                 c.Ports.TCPPort,
		"httpPort":                c.Ports.HTTPPort,
		"udpBound":                udp.Bound,
		"tcpBound":                c.Transport.Bound(),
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
		"appearOffline":           udp.AppearOffline,
		"wsConnectedClients":      c.Hub.GetConnectedClientsCount(),
		"wsConnected":             c.Hub.GetConnectedClientsCount() > 0,
		"lastEventReceivedTime":   lastRecvStr,
		"lastMessageRoundTripMs":  lastRTT,
		"lastHopTiming":           lastHop,
		"recentHopTimings":        c.Store.GetRecentHops(),
		"eventTimelines":          c.Log.SnapshotWithInterfaces(adapters),
		"clientObservations":      c.Log.ClientSnapshot(),
		"measurementNotes":        []string{"Durations use local monotonic clocks", "Cross-process/PC one-way transit is NOT VERIFIED; correlate by eventId", "stored_in_memory is not disk durability", "notification shown requires Electron show event; OS visual display NOT VERIFIED"},
		"pooledConnectionsCount":  poolCount,
		"pooledConnections":       poolStats,
		"retriesPerformed":        retriesCount,
		"timestamp":               time.Now().UnixMilli(),
		"adapters":                adapters,
	}
}
