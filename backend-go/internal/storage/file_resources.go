package storage

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"sync"

	"github.com/yourname/messenger-backend/internal/domain"
)

type fileBudget struct {
	mu                 sync.Mutex
	active             int
	peers              map[string]bool
	reserved           map[string]uint64
	space              func(string) (string, uint64, error)
	maxAttachmentBytes int64
}
type fileJob struct {
	store                    *Store
	owner, volume, directory string
	outstanding              uint64
	prepared                 bool
	claimed                  bool
	size                     int64
	written                  uint64
	closed                   bool
	temporary                []*os.File
	workspace                string
}
type fileJobReader struct {
	io.Reader
	job *fileJob
}
type fileBudgetWriter struct {
	io.Writer
	job      *fileJob
	prepared bool
}

// Owner is an authenticated device ID for LAN receives, empty for local work.
func (s *Store) BeginFileJob(owner string) (domain.FileJob, error) {
	b := &s.fileBudget
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.active >= domain.FileJobLimit || owner != "" && b.peers[owner] {
		return nil, domain.FileResourceError{Kind: "busy", Reason: "File transfers are busy. Wait for a current transfer to finish, then retry."}
	}
	dir := filepath.Join(filepath.Dir(s.DataFile), "attachments")
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	volume, free, err := s.fileSpace(dir)
	if err != nil {
		return nil, domain.FileResourceError{Kind: "disk", Reason: "Available storage could not be checked. Check the attachment drive and retry."}
	}
	if free < domain.FileDiskReserve || b.reserved[volume] > free-domain.FileDiskReserve {
		return nil, domain.FileResourceError{Kind: "disk", Reason: "Not enough available storage. Keep at least 256 MiB free on the attachment drive and retry."}
	}
	if b.peers == nil {
		b.peers = make(map[string]bool)
		b.reserved = make(map[string]uint64)
	}
	b.active++
	if owner != "" {
		b.peers[owner] = true
	}
	return &fileJob{store: s, owner: owner, volume: volume, directory: dir}, nil
}

type attachmentPolicy struct {
	Version            int   `json:"version"`
	MaxAttachmentBytes int64 `json:"maxAttachmentBytes"`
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
	if err := json.Unmarshal(data, &policy); err != nil || policy.Version != 1 || policy.MaxAttachmentBytes < 0 || policy.MaxAttachmentBytes > domain.MaxAttachmentLimitBytes {
		return fmt.Errorf("attachment policy is invalid; preserve the profile and review %s", path)
	}
	s.fileBudget.maxAttachmentBytes = policy.MaxAttachmentBytes
	return nil
}

// AttachmentPolicy reports the optional per-file limit. Zero means unlimited.
func (s *Store) AttachmentPolicy() int64 {
	s.fileBudget.mu.Lock()
	defer s.fileBudget.mu.Unlock()
	return s.fileBudget.maxAttachmentBytes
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
	if limit < 0 || limit > domain.MaxAttachmentLimitBytes {
		return fmt.Errorf("per-file limit must be between 0 and %d bytes", domain.MaxAttachmentLimitBytes)
	}
	b := &s.fileBudget
	b.mu.Lock()
	defer b.mu.Unlock()
	if b.active != 0 {
		return fmt.Errorf("wait for active file operations before changing the per-file limit")
	}
	if b.maxAttachmentBytes == limit {
		return nil
	}
	path := attachmentPolicyPath(s)
	data, err := json.Marshal(attachmentPolicy{Version: 1, MaxAttachmentBytes: limit})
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
		var uncertain *historyReplaceUncertain
		if errors.As(err, &uncertain) {
			// The new value may already be visible. Enforce it in this process
			// rather than allowing writes under the stale, weaker policy.
			b.maxAttachmentBytes = limit
		}
		return err
	}
	b.maxAttachmentBytes = limit
	return nil
}
func (s *Store) fileSpace(dir string) (string, uint64, error) {
	if s.Options.FileSpace != nil {
		return s.Options.FileSpace(dir)
	}
	if s.fileBudget.space == nil {
		s.fileBudget.space = nativeFileSpaceProbe()
	}
	return s.fileBudget.space(dir)
}
func (j *fileJob) reserve(n int64) error {
	b := &j.store.fileBudget
	b.mu.Lock()
	defer b.mu.Unlock()
	if j.closed || n < 0 {
		return fmt.Errorf("file operation is closed or has an invalid size")
	}
	if !j.prepared && b.maxAttachmentBytes > 0 && (j.written > uint64(b.maxAttachmentBytes) || j.outstanding > uint64(b.maxAttachmentBytes)-j.written || uint64(n) > uint64(b.maxAttachmentBytes)-j.written-j.outstanding) {
		return domain.FileResourceError{Kind: "limit", Reason: "This file exceeds the configured per-file limit. Change the limit in Settings or choose a smaller file."}
	}
	volume, free, err := j.store.fileSpace(j.directory)
	if err != nil || volume != j.volume {
		return domain.FileResourceError{Kind: "disk", Reason: "Available storage changed or could not be checked. Check the attachment drive and retry."}
	}
	needed := uint64(n)
	if free < domain.FileDiskReserve || b.reserved[volume] > free-domain.FileDiskReserve || needed > free-domain.FileDiskReserve-b.reserved[volume] || needed > math.MaxUint64-b.reserved[volume] {
		return domain.FileResourceError{Kind: "disk", Reason: "Not enough available storage for this file and active transfers. Free space on the attachment drive, then retry."}
	}
	b.reserved[volume] += needed
	j.outstanding += needed
	return nil
}
func (j *fileJob) consume(n uint64) {
	b := &j.store.fileBudget
	b.mu.Lock()
	defer b.mu.Unlock()
	if n > j.outstanding {
		n = j.outstanding
	}
	j.outstanding -= n
	b.reserved[j.volume] -= n
	j.written += n
}
func (j *fileJob) Prepare(size int64) error {
	if j.prepared {
		return fmt.Errorf("file size was already prepared")
	}
	// Bound and reserve sidecar/publication overhead too, including empty files.
	if size < 0 || size > math.MaxInt64-4096 {
		return fmt.Errorf("invalid file size")
	}
	if err := j.store.CheckAttachmentSize(size); err != nil {
		return err
	}
	j.prepared = true
	j.size = size
	if err := j.reserve(size + 4096); err != nil {
		j.prepared = false
		j.size = 0
		return err
	}
	return nil
}
func (j *fileJob) Reader(r io.Reader) io.Reader { return fileJobReader{r, j} }
func (j *fileJob) Writer(w io.Writer) io.Writer { return fileBudgetWriter{w, j, false} }
func (w fileBudgetWriter) Write(data []byte) (int, error) {
	if !w.prepared {
		if err := w.job.reserve(int64(len(data))); err != nil {
			return 0, err
		}
	}
	if fault := w.job.store.Options.FileIOFault; fault != nil {
		if err := fault("write"); err != nil {
			return 0, err
		}
	}
	n, err := w.Writer.Write(data)
	w.job.consume(uint64(n))
	return n, err
}
func (j *fileJob) TempFile() (*os.File, error) {
	if j.closed {
		return nil, fmt.Errorf("file operation is closed")
	}
	if j.workspace == "" {
		dir, err := os.MkdirTemp(j.directory, ".transfer-*")
		if err != nil {
			return nil, err
		}
		j.workspace = dir
	}
	file, err := os.CreateTemp(j.workspace, "part-*")
	if err == nil {
		j.temporary = append(j.temporary, file)
	}
	return file, err
}
func (j *fileJob) Close() error {
	b := &j.store.fileBudget
	b.mu.Lock()
	defer b.mu.Unlock()
	if j.closed {
		return nil
	}
	j.closed = true
	b.active--
	delete(b.peers, j.owner)
	b.reserved[j.volume] -= j.outstanding
	j.outstanding = 0
	// Remove only paths created by this job. Never recursively sweep stale folders.
	var result error
	for _, file := range j.temporary {
		file.Close()
		if err := os.Remove(file.Name()); err != nil && !os.IsNotExist(err) {
			result = err
		}
	}
	if j.workspace != "" {
		if err := os.Remove(j.workspace); err != nil && !os.IsNotExist(err) {
			result = err
		}
	}
	return result
}
