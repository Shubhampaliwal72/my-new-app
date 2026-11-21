package domain

import (
	"fmt"
	"io"
	"strings"
)

const FileOffer = "LYMORA_FILE_V1"
const GroupFileOffer = "LYMORA_GROUP_FILE_V1"

type FileUnsupportedError struct{}

func (FileUnsupportedError) Error() string {
	return ConnectionGuidance("FILE_PROTOCOL_UNCONFIRMED")
}

type FileAttachment struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	Type   string `json:"type"`
	SHA256 string `json:"sha256"`
}

// AttachmentInventory contains aggregate counts only. Candidate entries are
// not proof that data can be safely removed and must never trigger cleanup.
type AttachmentInventory struct {
	Files                int   `json:"files"`
	Bytes                int64 `json:"bytes"`
	ReferencedFiles      int   `json:"referencedFiles"`
	ReviewCandidates     int   `json:"reviewCandidates"`
	ReviewCandidateBytes int64 `json:"reviewCandidateBytes"`
	UnreadableEntries    int   `json:"unreadableEntries"`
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
	if !ValidAttachmentID(f.ID) || strings.TrimSpace(f.Name) == "" || len(f.Name) > 255 || f.Size < 0 || len(f.Type) > 128 {
		return fmt.Errorf("invalid attachment name, size or type")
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
