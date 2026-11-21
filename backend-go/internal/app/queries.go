package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"time"
)

func (s *Service) AttachmentInventory() (domain.AttachmentInventory, error) {
	store, ok := s.Store.(AttachmentInventoryStore)
	if !ok {
		return domain.AttachmentInventory{}, fmt.Errorf("attachment inventory unavailable")
	}
	return store.AttachmentInventory()
}

func (s *Service) Health() map[string]interface{} {
	return map[string]interface{}{"status": "UP", "appName": s.Config.AppName, "timestamp": time.Now().UnixMilli(), "port": s.Config.HTTPPort}
}
func (s *Service) Memory() map[string]interface{} { return diagnostics.Memory() }
func (s *Service) Peers(online bool) []*domain.Peer {
	if online {
		return s.Store.GetOnlinePeers()
	}
	return s.Store.GetAllPeers()
}
func (s *Service) Profile() *domain.Peer { return s.Store.GetSelfPeer() }
func (s *Service) History(peer string) []domain.LocalMessageView {
	if store, ok := s.Store.(interface {
		LocalMessageHistory(string) []domain.LocalMessageView
	}); ok {
		return store.LocalMessageHistory(peer)
	}
	var views []domain.LocalMessageView
	for _, message := range s.Store.GetMessages(peer) {
		views = append(views, domain.LocalMessageView{MessagePayload: *message})
	}
	return views
}
func (s *Service) Diagnostics() map[string]interface{} { return s.Collector.Collect() }
func (s *Service) Timings() map[string]interface{} {
	return map[string]interface{}{"eventTimelines": s.Log.Snapshot(), "clientObservations": s.Log.ClientSnapshot(), "note": "independent of store and connection-pool locks"}
}
func (s *Service) Observe(o domain.ClientObservation) bool { return s.Log.RecordObservation(o) }
func (s *Service) HandleWebSocket(w http.ResponseWriter, r *http.Request) {
	s.WebSocket.HandleWebSocket(w, r)
}
func (s *Service) Status() map[string]interface{} {
	self := s.Store.GetSelfPeer()
	active := self.IPAddress != "" && self.IPAddress != "127.0.0.1"
	status, msg := "SEARCHING", "Searching for Network"
	if active {
		status, msg = "ACTIVE", "LAN Engine Active"
	}
	return map[string]interface{}{"status": status, "lanEngineActive": active, "message": msg, "displayName": self.DisplayName, "ipAddress": self.IPAddress, "hostname": self.Hostname, "tcpPort": self.TCPPort}
}
func (s *Service) Adapters() []map[string]interface{} { return s.Netinfo.GetAllAdapters() }
