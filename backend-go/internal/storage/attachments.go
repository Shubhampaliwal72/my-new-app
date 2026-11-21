package storage

import (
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

// Only opaque generated IDs become paths; the display name never does.
func (s *Store) attachmentPath(id string) (string, error) {
	if !domain.ValidAttachmentID(id) {
		return "", fmt.Errorf("invalid attachment ID")
	}
	return filepath.Join(filepath.Dir(s.DataFile), "attachments", id), nil
}

// AttachmentInventory reports aggregate attachment usage and entries not
// referenced by current message history. It deliberately does not delete,
// rename, hash, or otherwise mutate any attachment data.
func (s *Store) AttachmentInventory() (domain.AttachmentInventory, error) {
	var result domain.AttachmentInventory
	referenced := make(map[string]struct{})
	s.Mu.RLock()
	for _, messages := range s.Messages {
		for _, message := range messages {
			if message != nil && message.FileAttachment != nil {
				referenced[message.FileAttachment.ID] = struct{}{}
			}
		}
	}
	for _, group := range s.Groups {
		for _, message := range group.Messages {
			if message.FileAttachment != nil {
				referenced[message.FileAttachment.ID] = struct{}{}
			}
		}
	}
	s.Mu.RUnlock()

	s.attachmentMu.Lock()
	defer s.attachmentMu.Unlock()
	dir := filepath.Join(filepath.Dir(s.DataFile), "attachments")
	entries, err := os.ReadDir(dir)
	if os.IsNotExist(err) {
		return result, nil
	}
	if err != nil {
		return result, fmt.Errorf("inspect attachment directory: %w", err)
	}
	for _, entry := range entries {
		name := entry.Name()
		if strings.HasSuffix(name, ".json") {
			id := strings.TrimSuffix(name, ".json")
			if domain.ValidAttachmentID(id) {
				if _, statErr := os.Lstat(filepath.Join(dir, id)); os.IsNotExist(statErr) {
					result.UnreadableEntries++
				}
			}
			continue
		}
		if !domain.ValidAttachmentID(name) {
			continue
		}
		info, statErr := os.Lstat(filepath.Join(dir, name))
		metaInfo, metaErr := os.Lstat(filepath.Join(dir, name+".json"))
		if statErr != nil || metaErr != nil || !info.Mode().IsRegular() || !metaInfo.Mode().IsRegular() {
			result.UnreadableEntries++
			continue
		}
		meta, file, openErr := s.OpenAttachment(name)
		if openErr != nil {
			result.UnreadableEntries++
			continue
		}
		_ = file.Close()
		result.Files++
		result.Bytes += meta.Size
		if _, ok := referenced[name]; ok {
			result.ReferencedFiles++
		} else {
			result.ReviewCandidates++
			result.ReviewCandidateBytes += meta.Size
		}
	}
	return result, nil
}
func (s *Store) OpenAttachment(id string) (domain.FileAttachment, io.ReadCloser, error) {
	var meta domain.FileAttachment
	name, err := s.attachmentPath(id)
	if err != nil {
		return meta, nil, err
	}
	data, err := os.ReadFile(name + ".json")
	if err != nil {
		return meta, nil, err
	}
	if err = json.Unmarshal(data, &meta); err != nil {
		return meta, nil, err
	}
	if err = meta.Validate(); err != nil || meta.ID != id {
		return meta, nil, fmt.Errorf("invalid attachment metadata")
	}
	file, err := os.Open(name)
	if err != nil {
		return meta, nil, err
	}
	stat, err := file.Stat()
	if err != nil || stat.Size() != meta.Size {
		file.Close()
		return meta, nil, fmt.Errorf("attachment is incomplete")
	}
	return meta, file, nil
}
func (s *Store) SaveAttachment(meta domain.FileAttachment, source io.Reader) (domain.FileAttachment, error) {
	return s.saveAttachment(meta, source, nil)
}

// saveAttachment lets resumable publication persist its ownership marker while
// holding the same no-overwrite lock used for the final attachment paths.
func (s *Store) saveAttachment(meta domain.FileAttachment, source io.Reader, beforePublish func(string, domain.FileAttachment) error) (domain.FileAttachment, error) {
	if err := meta.Validate(); err != nil {
		return meta, err
	}
	var job *fileJob
	if prepared, ok := source.(fileJobReader); ok {
		job = prepared.job
		if job.store != s || job.closed || job.claimed {
			return meta, fmt.Errorf("invalid file resource reservation")
		}
	} else {
		lease, err := s.BeginFileJob("")
		if err != nil {
			return meta, err
		}
		job = lease.(*fileJob)
		defer job.Close()
	}
	if job.prepared {
		if job.size != meta.Size {
			return meta, fmt.Errorf("file size differs from its reservation")
		}
	} else if err := job.Prepare(meta.Size); err != nil {
		return meta, err
	}
	job.claimed = true
	meta.Name = filepath.Base(strings.ReplaceAll(meta.Name, "\\", "/"))
	if meta.Name == "." || meta.Name == "/" {
		return meta, fmt.Errorf("invalid filename")
	}
	if meta.Type == "" {
		meta.Type = "application/octet-stream"
	}
	name, _ := s.attachmentPath(meta.ID)
	if err := os.MkdirAll(filepath.Dir(name), 0700); err != nil {
		return meta, err
	}
	temporary, err := os.CreateTemp(filepath.Dir(name), ".incoming-*")
	if err != nil {
		return meta, err
	}
	defer func() { temporary.Close(); os.Remove(temporary.Name()) }()
	hash := sha256.New()
	if _, err = io.CopyN(io.MultiWriter(fileBudgetWriter{Writer: temporary, job: job, prepared: true}, hash), source, meta.Size); err != nil {
		return meta, fmt.Errorf("incomplete file: %w", err)
	}
	checksum := hex.EncodeToString(hash.Sum(nil))
	if meta.SHA256 != "" && meta.SHA256 != checksum {
		return meta, fmt.Errorf("file checksum mismatch")
	}
	meta.SHA256 = checksum
	if err = temporary.Sync(); err != nil {
		return meta, err
	}
	if err = temporary.Close(); err != nil {
		return meta, err
	}
	s.attachmentMu.Lock()
	defer s.attachmentMu.Unlock()
	if existing, file, openErr := s.OpenAttachment(meta.ID); openErr == nil {
		file.Close()
		if existing.SHA256 == meta.SHA256 && existing.Size == meta.Size {
			return existing, nil
		}
		return meta, fmt.Errorf("attachment ID already exists")
	}
	for _, path := range []string{name, name + ".json"} {
		if _, err := os.Lstat(path); err == nil || !os.IsNotExist(err) {
			return meta, fmt.Errorf("attachment files already exist or cannot be checked; preserve them and review storage before retrying")
		}
	}
	if beforePublish != nil {
		if err = beforePublish(name, meta); err != nil {
			return meta, err
		}
	}
	if fault := s.Options.FileIOFault; fault != nil {
		if err := fault("publish"); err != nil {
			return meta, err
		}
	}
	if err = os.Rename(temporary.Name(), name); err != nil {
		return meta, err
	}
	// Count the payload as soon as its final opaque path exists. If sidecar
	// publication fails or the process stops here, the quota still accounts it.
	job.commitQuota(uint64(meta.Size))
	if fault := s.Options.FileIOFault; fault != nil {
		if err = fault("publish-metadata"); err != nil {
			return meta, err
		}
	}
	encoded, err := json.Marshal(meta)
	if err != nil {
		return meta, err
	}
	sidecar, err := os.CreateTemp(filepath.Dir(name), ".metadata-*")
	if err != nil {
		return meta, err
	}
	defer os.Remove(sidecar.Name())
	if _, err = sidecar.Write(encoded); err == nil {
		err = sidecar.Sync()
	}
	closeErr := sidecar.Close()
	if err == nil {
		err = closeErr
	}
	if err != nil {
		return meta, err
	}
	if err = os.Rename(sidecar.Name(), name+".json"); err != nil {
		return meta, err
	}
	return meta, nil
}
