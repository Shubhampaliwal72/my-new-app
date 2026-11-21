package storage

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
	"path/filepath"
)

const historySchemaVersion = 9

type UnsupportedHistorySchemaError struct{ Version int }

func (e *UnsupportedHistorySchemaError) Error() string {
	return fmt.Sprintf("unsupported history schema: found %d, supported 0-%d", e.Version, historySchemaVersion)
}

// LoadFromDisk is for startup or an otherwise idle store, not live state mutation.
// Decode/backup failures leave both the file and the in-memory history intact.
func (s *Store) LoadFromDisk() (loadErr error) {
	s.historyMu.Lock()
	defer s.historyMu.Unlock()
	defer func() { s.historyError = loadErr }()
	info, err := os.Lstat(s.DataFile)
	if os.IsNotExist(err) {
		if _, trustErr := os.Lstat(filepath.Join(filepath.Dir(s.DataFile), "trust-v1.json")); !os.IsNotExist(trustErr) {
			return fmt.Errorf("history is missing beside retained trust; preserve profile and restore history")
		}
		s.Clear, err = newClearState()
		s.SharedEdits = domain.CopySharedEdits(nil)
		s.SharedDeletes = domain.CopySharedDeletes(nil)
		s.SharedReactions = domain.CopySharedReactions(nil)
		s.SharedPins = domain.CopySharedPins(nil)
		s.Transfers = domain.CopyTransfers(nil)
		return err
	}
	if err != nil {
		return fmt.Errorf("inspect history: %w", err)
	}
	if !info.Mode().IsRegular() {
		return errors.New("history must be a regular file")
	}
	data, err := os.ReadFile(s.DataFile)
	if err != nil {
		return fmt.Errorf("read history: %w", err)
	}
	// Inspect the version before decoding fields whose types a future version
	// might have changed. null/arrays/scalars are not empty history snapshots.
	var header struct {
		SchemaVersion json.RawMessage `json:"schemaVersion"`
	}
	trimmed := bytes.TrimSpace(data)
	if len(trimmed) == 0 || trimmed[0] != '{' {
		return errors.New("history must contain a JSON object")
	}
	if err := json.Unmarshal(data, &header); err != nil {
		return fmt.Errorf("decode history header: %w", err)
	}
	version := 0 // Unversioned history is the supported legacy format.
	if len(header.SchemaVersion) != 0 {
		if bytes.Equal(header.SchemaVersion, []byte("null")) {
			return errors.New("history schema version must be an integer")
		}
		if err := json.Unmarshal(header.SchemaVersion, &version); err != nil {
			return fmt.Errorf("decode history schema version: %w", err)
		}
	}
	if version < 0 || version > historySchemaVersion {
		return &UnsupportedHistorySchemaError{Version: version}
	}
	var dump historySnapshot
	if err := json.Unmarshal(data, &dump); err != nil {
		return fmt.Errorf("decode history: %w", err)
	}
	if version >= 4 {
		if err := validateClearState(&dump); err != nil {
			return err
		}
	}
	// Required backups must succeed before applying state or starting a writer.
	for _, migration := range []struct {
		version int
		suffix  string
	}{{2, ".before-feature-expansion.bak"}, {3, ".before-local-actions.bak"}} {
		if version < migration.version {
			if err := preserveHistoryBackup(s.DataFile+migration.suffix, data); err != nil {
				return fmt.Errorf("preserve history migration backup: %w", err)
			}
		}
	}
	// Every migration backup is durable before an upgraded snapshot can replace
	// the source. Subsequent state ledgers are written together in one snapshot.
	if version < 7 {
		if err := preserveExactClearBackup(s.DataFile+".before-shared-reactions-v7.bak", data); err != nil {
			return fmt.Errorf("preserve shared reaction migration backup: %w", err)
		}
	}
	if version < 4 {
		var err error
		dump.Clear, err = newClearState()
		if err != nil {
			return err
		}
		if err = ensureSnapshotInstances(&dump); err != nil {
			return err
		}
		if err = validateClearState(&dump); err != nil {
			return err
		}
		if err = preserveExactClearBackup(s.DataFile+".before-durable-clear-v4.bak", data); err != nil {
			return err
		}
	}
	if version < 5 {
		// Historical records have no authenticated edit provenance. Never infer it.
		for _, list := range dump.Messages {
			for _, m := range list {
				if m != nil {
					m.EditProvenance = nil
				}
			}
		}
		for i := range dump.Groups {
			for j := range dump.Groups[i].Messages {
				dump.Groups[i].Messages[j].EditProvenance = nil
			}
		}
		dump.SharedEdits = domain.CopySharedEdits(nil)
		if err := validateSharedState(&dump); err != nil {
			return err
		}
		if err := preserveExactClearBackup(s.DataFile+".before-shared-edits-v5.bak", data); err != nil {
			return err
		}
		dump.SchemaVersion = 5
	} else {
		if err := hydrateSharedEvidence(&dump); err != nil {
			return err
		}
		if err := validateSharedState(&dump); err != nil {
			return err
		}
	}
	if err := s.initializeDeletes(&dump, version, data); err != nil {
		return err
	}
	if version < 7 {
		dump.SharedReactions = domain.CopySharedReactions(nil)
		dump.SchemaVersion = 7
		if err := validateReactionState(&dump); err != nil {
			return err
		}
	} else if err := validateReactionState(&dump); err != nil {
		return err
	}
	if version < 8 {
		if err := preserveExactClearBackup(s.DataFile+".before-shared-pins-v8.bak", data); err != nil {
			return fmt.Errorf("preserve shared pin migration backup: %w", err)
		}
		dump.SharedPins = domain.CopySharedPins(nil)
		dump.SchemaVersion = 8
		if err := validatePinState(&dump); err != nil {
			return err
		}
	} else if err := validatePinState(&dump); err != nil {
		return err
	}
	if err := s.initializeTransfers(&dump, version, data); err != nil {
		return err
	}
	s.Transfers = dump.Transfers
	s.SharedDeletes = dump.SharedDeletes
	s.SharedEdits = dump.SharedEdits
	s.SharedReactions = dump.SharedReactions
	s.SharedPins = dump.SharedPins
	s.Clear = dump.Clear
	for key, op := range s.Clear.Operations {
		if op.State == "pending" || op.State == "preparing" {
			op.State = "not-confirmed"
			s.Clear.Operations[key] = op
		}
	}
	s.LocalEdits = dump.LocalEdits
	s.DeletedMessages = dump.DeletedMessages
	s.Scheduled = make(map[string]domain.ScheduledMessage)
	for _, job := range dump.Scheduled {
		if job.ID != "" && job.DueAt > 0 && len(job.Body) <= 80000 && len(s.Scheduled) < 500 {
			s.Scheduled[job.ID] = job
		}
	}
	s.Groups = make(map[string]domain.GroupRecord)
	for _, group := range dump.Groups {
		if group.Group.ID != "" {
			s.Groups[group.Group.ID] = domain.CopyGroupRecord(group)
		}
	}
	if dump.Profile.DisplayName != "" {
		s.Profile.DisplayName = dump.Profile.DisplayName
	}
	if dump.Profile.ManualIPOverride != "" {
		s.Profile.ManualIPOverride = dump.Profile.ManualIPOverride
	}
	if dump.Peers != nil {
		s.Peers = dump.Peers
	}
	if dump.Messages != nil {
		s.Messages = dump.Messages
		for peer, list := range s.Messages {
			clean := make([]*domain.MessagePayload, 0, len(list))
			for _, message := range list {
				if domain.IsConversationMessage(message) {
					clean = append(clean, message)
				}
			}
			s.Messages[peer] = clean
		}
	}
	return nil
}

// Never replace a previous backup. A failed new backup is removed, so the next
// attempt cannot mistake a partial write for a usable recovery copy.
func preserveHistoryBackup(filename string, data []byte) (err error) {
	backup, err := os.OpenFile(filename, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
	if os.IsExist(err) {
		info, statErr := os.Lstat(filename)
		if statErr != nil {
			return statErr
		}
		if !info.Mode().IsRegular() {
			return errors.New("existing history backup is not a regular file")
		}
		previous, readErr := os.ReadFile(filename)
		if readErr != nil {
			return readErr
		}
		if !json.Valid(previous) || len(bytes.TrimSpace(previous)) == 0 || bytes.TrimSpace(previous)[0] != '{' {
			return errors.New("existing history backup is not a valid JSON object")
		}
		return nil
	}
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = os.Remove(filename)
		}
	}()
	if _, err = backup.Write(data); err == nil {
		err = backup.Sync()
	}
	closeErr := backup.Close()
	if err == nil {
		err = closeErr
	}
	return err
}

func (s *Store) SaveToDisk() {
	s.NotifySave()
}

func (s *Store) NotifySave() {
	if s.PersistenceWriter != nil {
		s.PersistenceWriter.Notify()
	}
}
