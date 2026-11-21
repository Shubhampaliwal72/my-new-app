package storage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

type transferPublication struct {
	Version    int    `json:"version"`
	TransferID string `json:"transferId"`
	Descriptor string `json:"descriptor"`
	Attachment string `json:"attachment"`
}

func (s *Store) publicationPath(id string) (string, error) {
	part, _, err := s.transferPaths(id)
	if err != nil {
		return "", err
	}
	return filepath.Join(filepath.Dir(part), id+".publish.json"), nil
}

// PublishTransferAttachment keeps an exact transfer-scoped intent before the
// final data rename. If the process stops between the data and sidecar writes,
// only a matching intent and full content digest can finish that publication.
func (s *Store) PublishTransferAttachment(id string) (domain.FileAttachment, error) {
	r, ok := s.Transfer(id)
	if !ok || r.Direction != "receive" || r.State != "publishing" || !r.PublishIntent {
		return domain.FileAttachment{}, fmt.Errorf("transfer has no durable publication intent")
	}
	part, _, err := s.transferPaths(id)
	if err != nil {
		return domain.FileAttachment{}, err
	}
	if err = safeTransferPath(part, false); err != nil {
		return domain.FileAttachment{}, err
	}
	meta := canonicalAttachment(r.Descriptor.File)
	markerPath, err := s.publicationPath(id)
	if err != nil {
		return domain.FileAttachment{}, err
	}
	marker := transferPublication{Version: 1, TransferID: id, Descriptor: r.Descriptor.Digest(), Attachment: meta.ID}
	if existing, readErr := readPublication(markerPath); readErr == nil {
		if existing != marker {
			return domain.FileAttachment{}, fmt.Errorf("publication intent conflicts with this transfer")
		}
		if completed, found, recoverErr := s.recoverPublished(meta); recoverErr != nil {
			return domain.FileAttachment{}, recoverErr
		} else if found {
			return completed, nil
		}
	} else if !os.IsNotExist(readErr) {
		return domain.FileAttachment{}, readErr
	}
	f, err := os.Open(part)
	if err != nil {
		return domain.FileAttachment{}, err
	}
	defer f.Close()
	return s.saveAttachment(meta, f, func(_ string, _ domain.FileAttachment) error {
		return writePublication(markerPath, marker)
	})
}

func canonicalAttachment(meta domain.FileAttachment) domain.FileAttachment {
	meta.Name = filepath.Base(strings.ReplaceAll(meta.Name, "\\", "/"))
	if meta.Type == "" {
		meta.Type = "application/octet-stream"
	}
	return meta
}

func readPublication(path string) (transferPublication, error) {
	var marker transferPublication
	if err := safeTransferPath(path, false); err != nil {
		return marker, err
	}
	b, err := os.ReadFile(path)
	if err != nil {
		return marker, err
	}
	if len(b) > 2048 {
		return marker, fmt.Errorf("publication intent is oversized")
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err = d.Decode(&marker); err != nil || marker.Version != 1 || !domain.ClearHex(marker.TransferID, 16) || !domain.ClearHex(marker.Descriptor, 32) || !domain.ValidAttachmentID(marker.Attachment) {
		return marker, fmt.Errorf("publication intent requires recovery")
	}
	if d.Decode(new(any)) != io.EOF {
		return marker, fmt.Errorf("publication intent has trailing data")
	}
	return marker, nil
}

func writePublication(path string, marker transferPublication) error {
	b, err := json.Marshal(marker)
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".publish-intent-*")
	if err != nil {
		return err
	}
	defer func() { tmp.Close(); _ = os.Remove(tmp.Name()) }()
	if _, err = tmp.Write(b); err == nil {
		err = tmp.Sync()
	}
	if err != nil {
		return err
	}
	if err = tmp.Close(); err != nil {
		return err
	}
	if err = os.Link(tmp.Name(), path); err == nil {
		return nil
	}
	old, readErr := readPublication(path)
	if readErr == nil && old == marker {
		return nil
	}
	return fmt.Errorf("cannot establish publication ownership: %w", err)
}

// recoverPublished repairs only the sidecar for a file whose transfer marker,
// expected attachment ID, exact length, and full digest all match. Ambiguous
// paths are preserved and reported, never overwritten.
func (s *Store) recoverPublished(meta domain.FileAttachment) (domain.FileAttachment, bool, error) {
	name, err := s.attachmentPath(meta.ID)
	if err != nil {
		return domain.FileAttachment{}, false, err
	}
	s.attachmentMu.Lock()
	defer s.attachmentMu.Unlock()
	if existing, file, openErr := s.OpenAttachment(meta.ID); openErr == nil {
		file.Close()
		if err = safeTransferPath(name+".json", false); err != nil {
			return domain.FileAttachment{}, false, fmt.Errorf("published metadata path requires recovery: %w", err)
		}
		if existing != meta {
			return domain.FileAttachment{}, false, fmt.Errorf("published attachment conflicts with transfer intent")
		}
		if err = verifyPublishedBytes(name, meta); err != nil {
			return domain.FileAttachment{}, false, err
		}
		return existing, true, nil
	}
	dataInfo, dataErr := os.Lstat(name)
	_, metaErr := os.Lstat(name + ".json")
	if os.IsNotExist(dataErr) && os.IsNotExist(metaErr) {
		return domain.FileAttachment{}, false, nil
	}
	if dataErr != nil || dataInfo == nil || !dataInfo.Mode().IsRegular() || dataInfo.Size() != meta.Size {
		return domain.FileAttachment{}, false, fmt.Errorf("published attachment path is ambiguous; preserved for recovery")
	}
	if metaErr == nil {
		return domain.FileAttachment{}, false, fmt.Errorf("attachment sidecar already exists; preserved for recovery")
	}
	if !os.IsNotExist(metaErr) {
		return domain.FileAttachment{}, false, fmt.Errorf("cannot inspect attachment sidecar; preserved for recovery")
	}
	if err = verifyPublishedBytes(name, meta); err != nil {
		return domain.FileAttachment{}, false, err
	}
	encoded, err := json.Marshal(meta)
	if err != nil {
		return domain.FileAttachment{}, false, err
	}
	tmp, err := os.CreateTemp(filepath.Dir(name), ".metadata-recovery-*")
	if err != nil {
		return domain.FileAttachment{}, false, err
	}
	tmpName := tmp.Name()
	defer os.Remove(tmpName)
	if _, err = tmp.Write(encoded); err == nil {
		err = tmp.Sync()
	}
	closeErr := tmp.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return domain.FileAttachment{}, false, err
	}
	if err = os.Link(tmpName, name+".json"); err != nil {
		return domain.FileAttachment{}, false, fmt.Errorf("cannot safely complete attachment sidecar: %w", err)
	}
	return meta, true, nil
}

func verifyPublishedBytes(name string, meta domain.FileAttachment) error {
	if err := safeTransferPath(name, false); err != nil {
		return fmt.Errorf("published attachment path requires recovery: %w", err)
	}
	f, err := os.Open(name)
	if err != nil {
		return err
	}
	info, statErr := f.Stat()
	h := sha256.New()
	_, copyErr := io.Copy(h, f)
	closeErr := f.Close()
	if statErr != nil || copyErr != nil || closeErr != nil || info.Size() != meta.Size || hex.EncodeToString(h.Sum(nil)) != meta.SHA256 {
		return fmt.Errorf("published bytes do not match transfer intent; preserved for recovery")
	}
	return nil
}

// cleanupCompletedTransfer removes only fully validated staging owned by a
// completed receive. Each removal is ordered so retry after interruption is
// safe; the published attachment and its history are never touched.
func (s *Store) cleanupCompletedTransfer(id string) error {
	r, ok := s.Transfer(id)
	if !ok || r.Direction != "receive" || r.State != "completed" {
		return fmt.Errorf("transfer is not a completed receive")
	}
	s.transferMu.Lock()
	defer s.transferMu.Unlock()
	part, checkpointPath, err := s.transferPaths(id)
	if err != nil {
		return err
	}
	checkpoint, err := readTransferCheckpoint(checkpointPath)
	checkpointExists := err == nil
	if err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("completed transfer staging requires review; preserved")
	}
	if checkpointExists {
		if checkpoint.Descriptor != r.Descriptor.Digest() {
			return fmt.Errorf("completed transfer staging requires review; preserved")
		}
		if checkpoint.Offset != fmt.Sprint(r.Descriptor.File.Size) || checkpoint.Prefix != r.Descriptor.File.SHA256 {
			return fmt.Errorf("completed transfer checkpoint does not match attachment; preserved")
		}
	} else if _, partErr := os.Lstat(part); !os.IsNotExist(partErr) {
		return fmt.Errorf("completed transfer checkpoint is missing; staging preserved")
	}
	if _, partErr := os.Lstat(part); partErr == nil {
		if !checkpointExists {
			return fmt.Errorf("completed transfer checkpoint is missing; staging preserved")
		}
		if err = safeTransferPath(part, false); err != nil {
			return err
		}
		if err = verifyPublishedBytes(part, r.Descriptor.File); err != nil {
			return fmt.Errorf("completed transfer staging differs; preserved: %w", err)
		}
		if err = os.Remove(part); err != nil {
			return err
		}
	} else if !os.IsNotExist(partErr) {
		return partErr
	}
	if checkpointExists {
		if err = os.Remove(checkpointPath); err != nil && !os.IsNotExist(err) {
			return err
		}
	}
	markerPath, err := s.publicationPath(id)
	if err != nil {
		return err
	}
	marker, err := readPublication(markerPath)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil || marker.TransferID != id || marker.Descriptor != r.Descriptor.Digest() || marker.Attachment != r.Descriptor.File.ID {
		return fmt.Errorf("publication marker conflicts with completed transfer; preserved")
	}
	if err = os.Remove(markerPath); err != nil && !os.IsNotExist(err) {
		return err
	}
	return nil
}
