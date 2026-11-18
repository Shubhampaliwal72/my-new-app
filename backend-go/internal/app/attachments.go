package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"strings"
)

func (s *Service) Attachment(id string) (domain.FileAttachment, io.ReadCloser, error) {
	repository, ok := s.Store.(domain.AttachmentRepository)
	if !ok {
		return domain.FileAttachment{}, nil, fmt.Errorf("file storage unavailable")
	}
	return repository.OpenAttachment(id)
}
func (s *Service) QueueAttachment(id, target, fileID string) (*domain.MessagePayload, error) {
	meta, file, err := s.Attachment(fileID)
	if err != nil {
		return nil, err
	}
	file.Close()
	if strings.HasPrefix(target, "group:") {
		sender, ok := s.Sender.(interface {
			SendGroupAttachment(string, string, domain.FileAttachment) (domain.GroupMessage, error)
		})
		if !ok {
			return nil, fmt.Errorf("group files are unavailable")
		}
		message, err := sender.SendGroupAttachment(strings.TrimPrefix(target, "group:"), id, meta)
		if err != nil {
			return nil, err
		}
		return &domain.MessagePayload{ID: message.ID, GroupID: message.GroupID, From: message.SenderName, To: target, Body: message.Body, Timestamp: message.Timestamp, Type: "FILE", Outgoing: true, Status: message.Status, FileAttachment: message.FileAttachment}, nil
	}
	sender, ok := s.Sender.(interface {
		SendAttachment(string, string, domain.FileAttachment) (*domain.MessagePayload, error)
	})
	if !ok {
		return nil, fmt.Errorf("file sending unavailable")
	}
	return sender.SendAttachment(id, target, meta)
}
func (s *Service) UploadAttachment(id, target, name, kind string, size int64, body io.Reader) (*domain.MessagePayload, error) {
	return s.UploadAttachmentContext(context.Background(), id, target, name, kind, size, body)
}

func (s *Service) UploadAttachmentContext(ctx context.Context, id, target, name, kind string, size int64, body io.Reader) (*domain.MessagePayload, error) {
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if target == "" {
		return nil, fmt.Errorf("select a device first")
	}
	repository, ok := s.Store.(domain.AttachmentRepository)
	if !ok {
		return nil, fmt.Errorf("file storage unavailable")
	}
	random := make([]byte, 16)
	if _, err := rand.Read(random); err != nil {
		return nil, err
	}
	meta, err := repository.SaveAttachment(domain.FileAttachment{ID: hex.EncodeToString(random), Name: name, Type: kind, Size: size}, body)
	if err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return s.QueueAttachment(id, target, meta.ID)
}
