package app

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

func (s *Service) SendMessage(req domain.SendMessageRequest, accepted time.Time) (*domain.MessagePayload, error) {
	if req.ReplyToMessageID != "" {
		sender, ok := s.Sender.(interface {
			SendReply(domain.SendMessageRequest, time.Time) (*domain.MessagePayload, error)
		})
		if !ok {
			return nil, fmt.Errorf("replies unavailable")
		}
		return sender.SendReply(req, accepted)
	}
	return s.Sender.SendMessageObserved(req.ID, req.TargetPeerID, req.Body, req.Type, req.DiagnosticID, accepted)
}
func (s *Service) MarkRead(peer string) { s.Store.MarkRead(peer) }
func (s *Service) ReadConversation(peer, requestedID string) {
	var ids []string
	for _, m := range s.Store.GetMessages(peer) {
		if !m.Outgoing && (m.Status != "READ" || m.ID == requestedID) {
			ids = append(ids, m.ID)
		}
	}
	s.Store.MarkRead(peer)
	if s.Connections != nil {
		for _, id := range ids {
			s.Connections.SendReadReceipt(peer, id)
		}
	}
}
func (s *Service) ReadReceipt(peer, id string) {
	if id != "" {
		s.Connections.SendReadReceipt(peer, id)
	}
}
func (s *Service) ClearMessages(peer, scope string) error {
	if s.Security != nil {
		return fmt.Errorf("review the fixed clear scope before confirming")
	}
	if scope == "everyone" {
		if _, err := s.Sender.SendMessage("", peer, "clear", "CLEAR_CHAT"); err != nil {
			return err
		}
	}
	s.Store.ClearMessages(peer)
	return nil
}
func (s *Service) SetTyping(id, target string, typing bool, accepted time.Time, counters ...uint64) {
	if target != "" && target != "self-station" {
		s.Typing.QueueTyping(target, typing, id, counters...)
	}
}
