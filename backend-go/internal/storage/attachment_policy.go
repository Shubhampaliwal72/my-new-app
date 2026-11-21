package storage

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"

	"github.com/yourname/messenger-backend/internal/domain"
)

type attachmentPolicy struct {
	Version            int   `json:"version"`
	MaxAttachmentBytes int64 `json:"maxAttachmentBytes"`
	MaxStorageBytes    int64 `json:"maxStorageBytes,omitempty"`
}

func attachmentPolicyPath(s *Store) string {
	return filepath.Join(filepath.Dir(s.DataFile), "attachment-policy.json")
}

func (s *Store) loadAttachmentPolicy() error {
	path := attachmentPolicyPath(s)
	data, err := os.ReadFile(path)
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read attachment policy: %w", err)
	}
	var policy attachmentPolicy
	if err := json.Unmarshal(data, &policy); err != nil || (policy.Version != 1 && policy.Version != 2) || policy.MaxAttachmentBytes < 0 || policy.MaxAttachmentBytes > domain.MaxAttachmentLimitBytes || policy.Version == 1 && policy.MaxStorageBytes != 0 || policy.MaxStorageBytes < 0 || policy.MaxStorageBytes > domain.MaxAttachmentLimitBytes {
		return fmt.Errorf("attachment policy is invalid; preserve the profile and review %s", path)
	}
	s.fileBudget.maxAttachmentBytes = policy.MaxAttachmentBytes
	s.fileBudget.maxStorageBytes = policy.MaxStorageBytes
	if policy.MaxStorageBytes > 0 {
		used, uncertain, scanErr := s.scanAttachmentStorage()
		if scanErr != nil {
			return fmt.Errorf("inspect attachment usage for configured storage limit: %w", scanErr)
		}
		s.fileBudget.storedBytes, s.fileBudget.quotaUncertain = used, uncertain
	}
	return nil
}

// AttachmentPolicy reports the optional per-file limit. Zero means unlimited.
func (s *Store) AttachmentPolicy() int64 {
	s.fileBudget.mu.Lock()
	defer s.fileBudget.mu.Unlock()
	return s.fileBudget.maxAttachmentBytes
}

func (s *Store) AttachmentLimits() (int64, int64) {
	s.fileBudget.mu.Lock()
	defer s.fileBudget.mu.Unlock()
	return s.fileBudget.maxAttachmentBytes, s.fileBudget.maxStorageBytes
}

func (s *Store) CheckAttachmentSize(size int64) error {
	s.fileBudget.mu.Lock()
	defer s.fileBudget.mu.Unlock()
	if size < 0 || size > math.MaxInt64-4096 {
		return fmt.Errorf("invalid file size")
	}
	if limit := s.fileBudget.maxAttachmentBytes; limit > 0 && size > limit {
		return domain.FileResourceError{Kind: "limit", Reason: "This file exceeds the configured per-file limit. Change the limit in Settings or choose a smaller file."}
	}
	return nil
}

// SetAttachmentPolicy atomically persists the user's per-file limit before it
// becomes active. It does not inspect or remove existing attachments.
func (s *Store) SetAttachmentPolicy(limit int64) error {
	_, storageLimit := s.AttachmentLimits()
	return s.SetAttachmentLimits(limit, storageLimit)
}

// SetAttachmentLimits persists per-file and aggregate saved-attachment limits.
// Lowering the aggregate limit never deletes files; it simply refuses future writes until usage fits.
func (s *Store) SetAttachmentLimits(limit, storageLimit int64) error {
	if limit < 0 || limit > domain.MaxAttachmentLimitBytes {
		return fmt.Errorf("per-file limit must be between 0 and %d bytes", domain.MaxAttachmentLimitBytes)
	}
	if storageLimit < 0 || storageLimit > domain.MaxAttachmentLimitBytes {
		return fmt.Errorf("storage limit must be between 0 and %d bytes", domain.MaxAttachmentLimitBytes)
	}
	b := &s.fileBudget
	s.attachmentMu.Lock()
	defer s.attachmentMu.Unlock()
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.active != 0 {
		return fmt.Errorf("wait for active file operations before changing attachment limits")
	}
	if b.maxAttachmentBytes == limit && b.maxStorageBytes == storageLimit {
		return nil
	}
	used, uncertain, err := s.scanAttachmentStorage()
	if err != nil {
		return err
	}
	path := attachmentPolicyPath(s)
	version := 2
	data, err := json.Marshal(attachmentPolicy{Version: version, MaxAttachmentBytes: limit, MaxStorageBytes: storageLimit})
	if err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".attachment-policy-*")
	if err != nil {
		return err
	}
	defer func() { _ = tmp.Close(); _ = os.Remove(tmp.Name()) }()
	if n, err := tmp.Write(data); err != nil {
		return err
	} else if n != len(data) {
		return fmt.Errorf("short attachment policy write")
	}
	if err := tmp.Sync(); err != nil {
		return err
	}
	if err := tmp.Close(); err != nil {
		return err
	}
	if err := replaceHistory(tmp.Name(), path); err != nil {
		var replaceUncertain *historyReplaceUncertain
		if errors.As(err, &replaceUncertain) {
			// The new value may already be visible. Enforce it in this process
			// rather than allowing writes under the stale, weaker policy.
			b.maxAttachmentBytes = limit
			b.maxStorageBytes = storageLimit
			b.storedBytes = used
			b.quotaUncertain = uncertain
		}
		return err
	}
	b.maxAttachmentBytes = limit
	b.maxStorageBytes = storageLimit
	b.storedBytes = used
	b.quotaUncertain = uncertain
	return nil
}

// scanAttachmentStorage counts final attachment payloads by opaque ID. Unknown or non-regular
// ID paths make the result uncertain; callers may keep existing data but must refuse new writes.
func (s *Store) scanAttachmentStorage() (uint64, bool, error) {
	dir := filepath.Join(filepath.Dir(s.DataFile), "attachments")
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return 0, false, nil
	}
	if err != nil {
		return 0, true, fmt.Errorf("read attachment directory: %w", err)
	}
	var total uint64
	uncertain := false
	for _, entry := range entries {
		if !domain.ValidAttachmentID(entry.Name()) {
			continue
		}
		info, statErr := os.Lstat(filepath.Join(dir, entry.Name()))
		if statErr != nil || !info.Mode().IsRegular() || info.Size() < 0 {
			uncertain = true
			continue
		}
		size := uint64(info.Size())
		if size > ^uint64(0)-total {
			return 0, true, fmt.Errorf("attachment byte total overflow")
		}
		total += size
	}
	return total, uncertain, nil
}
