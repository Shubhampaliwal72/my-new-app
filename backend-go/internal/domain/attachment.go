package domain

import (
	"fmt"
	"io"
	"strings"
)

const MaxAttachmentSize int64 = 25 * 1024 * 1024
const FileOffer = "LYMORA_FILE_V1"

type FileUnsupportedError struct{}

func (FileUnsupportedError) Error() string {
	return "The other device needs the updated app to receive files."
}

type FileAttachment struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	Type   string `json:"type"`
	SHA256 string `json:"sha256"`
}

func ValidAttachmentID(id string) bool {
	if len(id) != 32 {
		return false
	}
	for _, r := range id {
		if !(r >= '0' && r <= '9' || r >= 'a' && r <= 'f') {
			return false
		}
	}
	return true
}
func (f FileAttachment) Validate() error {
	if !ValidAttachmentID(f.ID) || strings.TrimSpace(f.Name) == "" || len(f.Name) > 255 || f.Size < 0 || f.Size > MaxAttachmentSize || len(f.Type) > 128 {
		return fmt.Errorf("invalid attachment; maximum file size is 25 MB")
	}
	if f.SHA256 != "" {
		if len(f.SHA256) != 64 {
			return fmt.Errorf("invalid file checksum")
		}
		for _, r := range f.SHA256 {
			if !(r >= '0' && r <= '9' || r >= 'a' && r <= 'f') {
				return fmt.Errorf("invalid file checksum")
			}
		}
	}
	return nil
}

type AttachmentRepository interface {
	SaveAttachment(FileAttachment, io.Reader) (FileAttachment, error)
	OpenAttachment(string) (FileAttachment, io.ReadCloser, error)
}
