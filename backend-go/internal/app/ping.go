package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"strconv"
	"strings"
	"time"
)

type PingRequest struct {
	PeerID    string `json:"peerId"`
	IPAddress string `json:"ipAddress"`
	TCPPort   int    `json:"tcpPort"`
}

func (s *Service) Ping(req PingRequest) (map[string]interface{}, error) {
	ip, port := s.pingTarget(req)
	if ip == "" {
		return nil, fmt.Errorf("Missing ipAddress or peerId")
	}
	s.Discovery.SendDirectPresence(ip, "PING")
	start := time.Now()
	self := s.Store.GetSelfPeer()
	ok, _ := s.Prober.ProbeTCP(ip, port, config.MessageDeadline, self, s.Store.View().InstanceID)
	latency := time.Since(start).Milliseconds()
	status, errStr := "PING_SENT", ""
	if ok {
		s.pingOnline(ip, port)
		status = "ONLINE"
	} else {
		errStr = fmt.Sprintf("tcp ping to %s:%d failed", ip, port)
	}
	return map[string]interface{}{"success": ok, "ipAddress": ip, "tcpPort": port, "reachable": ok, "latencyMs": latency, "error": errStr, "status": status, "timestamp": time.Now().UnixMilli()}, nil
}
func (s *Service) pingTarget(req PingRequest) (string, int) {
	ip := strings.TrimSpace(req.IPAddress)
	port := req.TCPPort
	if port <= 0 {
		port = s.Config.TCPPort
	}
	if ip == "" && req.PeerID != "" {
		parts := strings.Split(req.PeerID, ":")
		if len(parts) >= 1 {
			ip = strings.TrimSpace(parts[0])
		}
		if len(parts) >= 2 {
			if p, err := strconv.Atoi(parts[1]); err == nil && p > 0 {
				port = p
			}
		}
	}
	return ip, port
}
func (s *Service) pingOnline(ip string, port int) {
	v := s.Store.View()
	v.PeerMu.Lock()
	if p, ok := v.Peers[fmt.Sprintf("%s:%d", ip, port)]; ok {
		p.Status = "ONLINE"
		p.LastSeenEpochMs = time.Now().UnixMilli()
	}
	v.PeerMu.Unlock()
	s.Publisher.BroadcastTopic("/topic/peers", s.Store.GetAllPeers())
}
