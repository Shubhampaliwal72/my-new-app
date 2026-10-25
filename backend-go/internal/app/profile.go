package app

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

type ProfileUpdate struct {
	DisplayName      string  `json:"displayName"`
	ManualIPOverride *string `json:"manualIpOverride"`
}

func (s *Service) UpdateProfile(req ProfileUpdate) {
	v := s.Store.View()
	v.ProfileMu.Lock()
	if req.DisplayName != "" {
		v.Profile.DisplayName = req.DisplayName
	}
	if req.ManualIPOverride != nil {
		value := strings.TrimSpace(*req.ManualIPOverride)
		if value == "auto" || value == "clear" {
			value = ""
		}
		v.Profile.ManualIPOverride = value
		if value == "" {
			v.Profile.IPAddress = v.Profile.AutoDetectedIP
		}
	}
	v.ProfileMu.Unlock()
	s.Store.SaveToDisk()
	s.Discovery.BroadcastPresence("ONLINE")
}
func (s *Service) NetworkRefresh(force bool) map[string]interface{} {
	if force {
		newIP := s.Netinfo.ResolveLocalIPv4()
		s.Store.UpdateActiveIP(newIP)
		go s.Discovery.TriggerSubnetSweep()
	}
	self := s.Store.GetSelfPeer()
	adapters := s.Netinfo.GetAllAdapters()
	return map[string]interface{}{"status": "ACTIVE", "lanEngineActive": true, "ipAddress": self.IPAddress, "displayName": self.DisplayName, "hostname": self.Hostname, "tcpPort": self.TCPPort, "autoDetectedIp": self.AutoDetectedIP, "manualIpOverride": self.ManualIPOverride, "adapters": adapters, "timestamp": time.Now().UnixMilli()}
}
func (s *Service) Scan() *domain.Peer {
	go func() { s.Discovery.BroadcastPresence("ONLINE"); s.Discovery.TriggerSubnetSweep() }()
	return s.Store.GetSelfPeer()
}
func (s *Service) AddManualPeer(req domain.ManualPeerRequest) *domain.Peer {
	return s.Discovery.AddManualPeer(req)
}
func (s *Service) SetAppearOffline(value bool) { s.Discovery.SetAppearOffline(value) }
func (s *Service) IsAppearOffline() bool       { return s.Discovery.IsAppearOffline() }
func (s *Service) Prewarm(peer string) {
	if peer != "" {
		s.Connections.Prewarm(peer)
	}
}
func (s *Service) ResetConnections() { s.Pool.ResetAll() }
