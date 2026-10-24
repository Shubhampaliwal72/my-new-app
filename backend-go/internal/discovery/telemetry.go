package discovery

import (
	"github.com/yourname/messenger-backend/internal/domain"
)

func (u *Manager) Telemetry() domain.DiscoveryTelemetry {
	s := domain.DiscoveryTelemetry{LastSent: u.LastSent.Load(), LastReceived: u.LastReceived.Load()}
	u.TelemetryMu.RLock()
	s.LastRecvIP = u.LastRecvIP
	s.LastRecvType = u.LastRecvType
	s.LastSentTarget = u.LastSentTarget
	s.DistinctCount = len(u.DistinctSourceIPs)
	u.TelemetryMu.RUnlock()
	s.PacketsSent = u.PacketsSent.Load()
	s.PacketsRecv = u.PacketsRecv.Load()
	s.BindFailed = u.BindFailed.Load()
	s.StartTimeMS = u.StartTimeMs
	s.Bound = !s.BindFailed && u.Conn != nil
	s.AppearOffline = u.IsAppearOffline()
	return s
}
