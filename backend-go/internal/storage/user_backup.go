package storage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"time"
	"unicode/utf8"

	"github.com/yourname/messenger-backend/internal/domain"
)

const (
	backupMagic     = "LYMORA-BACKUP\x01"
	backupKDFRounds = 600000
	maxBackupBytes  = 256 << 20
)

type backupManifest struct {
	Format        int                `json:"format"`
	CreatedAt     int64              `json:"createdAt"`
	HistorySHA256 string             `json:"historySha256"`
	Attachments   []backupAttachment `json:"attachments"`
}
type backupAttachment struct {
	ID     string `json:"id"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}
type backupContents struct {
	Manifest    backupManifest
	History     json.RawMessage   `json:"history"`
	Attachments map[string][]byte `json:"-"`
}

// ExportUserBackup returns an authenticated, password-encrypted archive. It
// contains visible conversation data and referenced attachment bytes only.
// Local trust, identity, transfer, and security-operation state are excluded.
func (s *Store) ExportUserBackup(password string) ([]byte, error) {
	if utf8.RuneCountInString(password) < 12 || utf8.RuneCountInString(password) > 1024 {
		return nil, errors.New("backup password must contain 12-1024 characters")
	}
	if s.PersistenceWriter == nil {
		return nil, errors.New("history persistence unavailable")
	}
	s.PersistenceWriter.FlushMu.Lock()
	defer s.PersistenceWriter.FlushMu.Unlock()
	s.historyMu.Lock()
	defer s.historyMu.Unlock()
	if s.historyError != nil {
		return nil, errors.New("history recovery is required before creating a backup")
	}
	d := s.snapshotHeader()
	s.Mu.RLock()
	s.snapshotBody(d)
	s.Mu.RUnlock()
	backup := sanitizeBackupSnapshot(d)
	attachments := map[string][]byte{}
	manifest := backupManifest{Format: 1, CreatedAt: time.Now().UTC().Unix()}
	ids := referencedAttachments(backup)
	for _, id := range ids {
		meta, file, err := s.OpenAttachment(id)
		if err != nil {
			return nil, fmt.Errorf("backup attachment %s is unavailable: %w", id, err)
		}
		data, readErr := io.ReadAll(io.LimitReader(file, maxBackupBytes+1))
		closeErr := file.Close()
		if readErr != nil {
			return nil, readErr
		}
		if closeErr != nil {
			return nil, closeErr
		}
		if int64(len(data)) != meta.Size || len(data) > maxBackupBytes {
			return nil, errors.New("backup attachment size is invalid or exceeds the archive limit")
		}
		sum := sha256.Sum256(data)
		digest := hex.EncodeToString(sum[:])
		if meta.SHA256 != "" && meta.SHA256 != digest {
			return nil, errors.New("backup attachment checksum mismatch")
		}
		meta.SHA256 = digest
		setAttachmentMeta(backup, id, meta)
		attachments[id] = data
		manifest.Attachments = append(manifest.Attachments, backupAttachment{ID: id, Size: int64(len(data)), SHA256: digest})
	}
	history, err := json.Marshal(backup)
	if err != nil {
		return nil, err
	}
	manifest.HistorySHA256 = digestHex(history)
	plain, err := encodeBackupZip(manifest, history, attachments)
	if err != nil {
		return nil, err
	}
	return encryptBackup(plain, password)
}

// RestoreUserBackup merges only sanitized conversation records. The store's
// current identity, trust, peer registry, and authoritative operation ledgers
// are always retained. New attachment files are published before the single
// atomic history commit; newly published files are removed if the commit fails.
func (s *Store) RestoreUserBackup(archive []byte, password string) (domain.UserBackupRestoreResult, error) {
	result := domain.UserBackupRestoreResult{}
	plain, err := decryptBackup(archive, password)
	if err != nil {
		return result, err
	}
	parsed, err := decodeBackupZip(plain)
	if err != nil {
		return result, err
	}
	incoming, err := decodeSafeHistory(parsed.History)
	if err != nil {
		return result, err
	}
	if err = verifyBackupAttachments(parsed.Manifest, incoming, parsed.Attachments); err != nil {
		return result, err
	}
	if s.PersistenceWriter == nil {
		return result, errors.New("history persistence unavailable")
	}
	newFiles := []string{}
	mergedCount := 0
	err = s.historyTransaction(func(current *historySnapshot) (bool, error) {
		if incoming.SchemaVersion != historySchemaVersion {
			return false, errors.New("backup schema is incompatible with this Lymora version")
		}
		mergedCount = countNewBackupMessages(current, incoming)
		preRestoreSnapshot, snapshotErr := json.MarshalIndent(current, "", "  ")
		if snapshotErr != nil {
			return false, fmt.Errorf("could not snapshot pre-restore history: %w", snapshotErr)
		}
		needBackup := mergedCount > 0
		for id := range parsed.Attachments {
			if _, file, openErr := s.OpenAttachment(id); os.IsNotExist(openErr) {
				needBackup = true
			} else if openErr != nil {
				return false, fmt.Errorf("cannot safely inspect existing attachment %s: %w", id, openErr)
			} else {
				_ = file.Close()
			}
		}
		if needBackup {
			if _, backupErr := createPreRestoreBackup(filepath.Dir(s.DataFile), preRestoreSnapshot); backupErr != nil {
				return false, fmt.Errorf("verified pre-restore backup failed: %w", backupErr)
			}
		}
		if err := mergeBackupMessages(current, incoming); err != nil {
			return false, err
		}
		for id, content := range parsed.Attachments {
			meta := attachmentMetadata(incoming, id)
			if existing, file, openErr := s.OpenAttachment(id); openErr == nil {
				actual := sha256.New()
				_, hashErr := io.Copy(actual, file)
				_ = file.Close()
				if hashErr != nil || existing.Size != meta.Size || hex.EncodeToString(actual.Sum(nil)) != meta.SHA256 {
					return false, fmt.Errorf("attachment %s conflicts with existing data", id)
				}
				continue
			} else if !os.IsNotExist(openErr) {
				return false, fmt.Errorf("cannot safely inspect existing attachment %s: %w", id, openErr)
			}
			if _, saveErr := s.SaveAttachment(meta, bytes.NewReader(content)); saveErr != nil {
				return false, fmt.Errorf("could not stage attachment %s: %w", id, saveErr)
			}
			newFiles = append(newFiles, id)
		}
		return mergedCount > 0 || len(newFiles) > 0, nil
	}, func(current *historySnapshot) {
		s.Messages = current.Messages
		s.Clear = current.Clear
		s.Groups = make(map[string]domain.GroupRecord, len(current.Groups))
		for _, g := range current.Groups {
			s.Groups[g.Group.ID] = domain.CopyGroupRecord(g)
		}
	})
	if err != nil {
		var uncertain *historyReplaceUncertain
		if !errors.As(err, &uncertain) {
			for _, id := range newFiles {
				s.removeOwnedBackupAttachment(id)
			}
		}
		return result, err
	}
	result.Messages = mergedCount
	result.Attachments = len(newFiles)
	result.Changed = mergedCount > 0 || len(newFiles) > 0
	return result, nil
}

func (s *Store) removeOwnedBackupAttachment(id string) {
	if !domain.ValidAttachmentID(id) {
		return
	}
	base := filepath.Join(filepath.Dir(s.DataFile), "attachments", id)
	for _, suffix := range []string{"", ".json"} {
		_ = os.Remove(base + suffix)
	}
}
func createPreRestoreBackup(dir string, data []byte) (string, error) {
	f, err := os.CreateTemp(dir, "messengerdb.before-restore-*.bak")
	if err != nil {
		return "", err
	}
	name := f.Name()
	ok := false
	defer func() {
		if !ok {
			_ = os.Remove(name)
		}
	}()
	if _, err = f.Write(data); err != nil {
		_ = f.Close()
		return "", err
	}
	if err = f.Sync(); err != nil {
		_ = f.Close()
		return "", err
	}
	if err = f.Close(); err != nil {
		return "", err
	}
	check, err := os.ReadFile(name)
	if err != nil {
		return "", err
	}
	if !bytes.Equal(check, data) {
		return "", errors.New("pre-restore backup verification mismatch")
	}
	ok = true
	return name, nil
}
