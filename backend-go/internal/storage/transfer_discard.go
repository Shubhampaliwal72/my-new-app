package storage

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"os"

	"github.com/yourname/messenger-backend/internal/domain"
)

// DiscardTransferPartial is intentionally separate from Cancel: only a
// cancelled receive can discard its exact validated staging files.
func (s *Store) DiscardTransferPartial(id, conversation string) error {
	r, ok := s.Transfer(id)
	if !ok || r.Direction != "receive" || r.Peer != conversation || r.State != "cancelled" {
		return fmt.Errorf("only a cancelled incoming transfer in this conversation can be discarded")
	}
	s.transferMu.Lock()
	defer s.transferMu.Unlock()
	part, checkpointPath, err := s.transferPaths(id)
	if err != nil {
		return err
	}
	checkpoint, err := readTransferCheckpoint(checkpointPath)
	if os.IsNotExist(err) {
		if _, partErr := os.Lstat(part); !os.IsNotExist(partErr) {
			return fmt.Errorf("transfer checkpoint is missing; partial file preserved for recovery")
		}
		return s.removePublicationMarker(id, r)
	}
	if err != nil || checkpoint.Descriptor != r.Descriptor.Digest() {
		return fmt.Errorf("transfer files do not match the saved identity; preserved for recovery")
	}
	offset, err := domain.DecimalBytes(checkpoint.Offset)
	if err != nil || offset > r.Descriptor.File.Size {
		return fmt.Errorf("transfer checkpoint is invalid; preserved for recovery")
	}
	if err = safeTransferPath(part, false); err == nil {
		f, openErr := os.Open(part)
		if openErr != nil {
			return openErr
		}
		h := sha256.New()
		_, copyErr := io.CopyN(h, f, offset)
		closeErr := f.Close()
		if copyErr != nil || closeErr != nil || hex.EncodeToString(h.Sum(nil)) != checkpoint.Prefix {
			return fmt.Errorf("partial bytes do not match the saved checkpoint; preserved for recovery")
		}
		if err = os.Remove(part); err != nil {
			return err
		}
	} else if !os.IsNotExist(err) {
		return err
	}
	if err = os.Remove(checkpointPath); err != nil && !os.IsNotExist(err) {
		return err
	}
	return s.removePublicationMarker(id, r)
}

func (s *Store) removePublicationMarker(id string, r domain.TransferRecord) error {
	markerPath, err := s.publicationPath(id)
	if err != nil {
		return err
	}
	marker, err := readPublication(markerPath)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil || marker.TransferID != id || marker.Descriptor != r.Descriptor.Digest() || marker.Attachment != r.Descriptor.File.ID {
		return fmt.Errorf("publication marker conflicts with transfer; preserved for recovery")
	}
	if err = os.Remove(markerPath); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
