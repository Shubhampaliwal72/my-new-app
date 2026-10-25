package app

import (
	"github.com/yourname/messenger-backend/internal/domain"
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
func (s *Service) SetTyping(id, target string, typing bool, accepted time.Time, counters ...uint64) {
	if target != "" && target != "self-station" {
		s.Typing.QueueTyping(target, typing, id, counters...)
	}
}
