package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"time"
)

func (s *Service) SendMessage(req domain.SendMessageRequest, accepted time.Time) (*domain.MessagePayload, error) {
	return s.Sender.SendMessageObserved(req.ID, req.TargetPeerID, req.Body, req.Type, req.DiagnosticID, accepted)
}
func (s *Service) MarkRead(peer string) { s.Store.MarkRead(peer) }
func (s *Service) ReadReceipt(peer, id string) {
	if id != "" {
		s.Connections.SendReadReceipt(peer, id)
	}
}
func (s *Service) ClearMessages(peer, scope string) {
	s.Store.ClearMessages(peer)
	if scope == "everyone" {
		go func() { _, _ = s.Sender.SendMessage("", peer, "clear", "CLEAR_CHAT") }()
	}
}
func (s *Service) SetTyping(id, target string, typing bool, accepted time.Time) {
	trace := s.Log.Begin(id, "typing", "sender", "UDP", target)
	trace.Mu.Lock()
	trace.Start = accepted
	trace.Last = accepted
	trace.Mu.Unlock()
	trace.Mark("backend_accepted", "typing HTTP entry -> request decoded")
	self := s.Store.GetSelfPeer()
	peerKey := fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort)
	payload := domain.TypingEvent(peerKey, self.DisplayName, self.IPAddress, target, typing, time.Now().UnixMilli())
	s.Publisher.BroadcastTopic("/topic/typing", payload)
	s.forwardTyping(target, typing, trace)
	trace.Mark("typing_http_completed", "UDP attempt and TCP coalescer submission returned")
}
func (s *Service) forwardTyping(target string, typing bool, trace *diagnostics.Trace) {
	if target == "" || target == "self-station" {
		return
	}
	targetIP := target
	if strings.Contains(targetIP, ":") {
		targetIP = strings.Split(targetIP, ":")[0]
	} else {
		s.Store.View().PeerMu.RLock()
		if p, ok := s.Store.View().Peers[target]; ok && p != nil {
			targetIP = p.IPAddress
		}
		s.Store.View().PeerMu.RUnlock()
	}
	s.Discovery.SendDirectTyping(targetIP, typing, target, trace)
	s.Typing.QueueTyping(target, typing, trace.EventID)
	trace.Mark("tcp_coalescer_submitted", "first/stopped immediate, continuing starts may be suppressed by existing rate limit")
}
