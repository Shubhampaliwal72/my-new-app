package storage

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func writeHistoryFixture(t *testing.T, filename string, data []byte) {
	t.Helper()
	if err := os.WriteFile(filename, data, 0600); err != nil {
		t.Fatal(err)
	}
}

func assertHistoryBytes(t *testing.T, filename string, expected []byte) {
	t.Helper()
	actual, err := os.ReadFile(filename)
	if err != nil || !bytes.Equal(actual, expected) {
		t.Fatalf("history bytes changed or unreadable: %v", err)
	}
}

func stopHistoryWriter(t *testing.T, s *Store) {
	t.Helper()
	close(s.PersistenceWriter.StopCh)
	select {
	case <-s.PersistenceWriter.DoneCh:
	case <-time.After(3 * time.Second):
		t.Fatal("history writer did not join")
	}
}

func TestHistoryInvalidSnapshotsPreservedAcrossFailedRestarts(t *testing.T) {
	for _, fixture := range []struct {
		name        string
		json        string
		unsupported bool
	}{
		{"malformed", "{broken original history", false},
		{"truncated", `{"schemaVersion":3,"messages":`, false},
		{"empty", "", false},
		{"null", "null", false},
		{"array", "[]", false},
		{"scalar", "42", false},
		{"typed-field-error", `{"schemaVersion":3,"messages":"private original data"}`, false},
		{"future", `{"schemaVersion":99,"futureOnlyData":"must survive"}`, true},
		{"future-changed-field-types", fmt.Sprintf(`{"schemaVersion":%d,"messages":"new future format"}`, historySchemaVersion+1), true},
		{"negative", `{"schemaVersion":-1}`, true},
		{"null-version", `{"schemaVersion":null}`, false},
		{"string-version", `{"schemaVersion":"3"}`, false},
		{"fraction-version", `{"schemaVersion":3.5}`, false},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			dir := t.TempDir()
			filename := filepath.Join(dir, "messengerdb.json")
			original := []byte(fixture.json)
			writeHistoryFixture(t, filename, original)
			for restart := 0; restart < 3; restart++ {
				s, err := New(dir, Options{Debounce: time.Hour})
				if err == nil || s != nil {
					t.Fatal("failed load returned a usable store/writer")
				}
				var schemaErr *UnsupportedHistorySchemaError
				if errors.As(err, &schemaErr) != fixture.unsupported {
					t.Fatalf("incorrect recovery error: %v", err)
				}
				assertHistoryBytes(t, filename, original)
			}
			files, err := os.ReadDir(dir)
			if err != nil || len(files) != 1 {
				t.Fatal("failed initialization created a backup, replacement or temporary file")
			}
		})
	}
}

func TestHistoryUnreadablePathAndDirectoryInitializationFailClosed(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "messengerdb.json")
	if err := os.Mkdir(filename, 0700); err != nil {
		t.Fatal(err)
	}
	sentinel := filepath.Join(filename, "preserve.txt")
	writeHistoryFixture(t, sentinel, []byte("do not replace this directory"))
	for restart := 0; restart < 2; restart++ {
		if s, err := New(dir, Options{}); err == nil || s != nil {
			t.Fatal("non-regular history accepted")
		}
		assertHistoryBytes(t, sentinel, []byte("do not replace this directory"))
	}
	blocked := filepath.Join(t.TempDir(), "file-not-directory")
	writeHistoryFixture(t, blocked, []byte("preserve"))
	if s, err := New(filepath.Join(blocked, "data"), Options{}); err == nil || s != nil {
		t.Fatal("directory initialization failure ignored")
	}
	assertHistoryBytes(t, blocked, []byte("preserve"))
}

func TestHistoryMissingFileFirstRunAndRestart(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "new-data")
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil || s == nil || s.PersistenceWriter == nil {
		t.Fatalf("first run: %v", err)
	}
	if _, err := os.Stat(s.DataFile); !os.IsNotExist(err) {
		t.Fatal("constructor unexpectedly wrote history")
	}
	stopHistoryWriter(t, s)
	restarted, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	stopHistoryWriter(t, restarted)
}

func TestHistorySupportedVersionsPreserveStateAndMigrationBackups(t *testing.T) {
	for version := 0; version <= 3; version++ {
		t.Run(fmt.Sprint(version), func(t *testing.T) {
			dir := t.TempDir()
			versionField := ""
			if version > 0 {
				versionField = fmt.Sprintf(`"schemaVersion":%d,`, version)
			}
			original := []byte(`{` + versionField + `
  "profile":{"displayName":"Existing User","manualIpOverride":"192.0.2.10"},
  "peers":{"peer":{"id":"peer","displayName":"Teammate"}},
  "messages":{"peer":[{"id":"saved","type":"text","body":"hello 世界","status":"DELIVERED"}]},
  "localEdits":{"peer":{"saved":{"body":"local edit","revision":1}}},
  "deletedMessages":{"peer":{"deleted":123}},
  "scheduled":[{"id":"job","body":"later","dueAt":9999999999999}],
  "groups":[{"group":{"id":"team","name":"Team","revision":7},"messages":[{"id":"group-message","body":"group history"}],"outbox":{"control":{"id":"control","type":"PROBE"}}}]
}`)
			filename := filepath.Join(dir, "messengerdb.json")
			writeHistoryFixture(t, filename, original)
			s, err := New(dir, Options{Debounce: time.Hour})
			if err != nil {
				t.Fatal(err)
			}
			assertHistoryBytes(t, filename+".before-durable-clear-v4.bak", original) // Approved v4 migration preserves exact original bytes.
			var upgraded historySnapshot
			if json.Unmarshal(readClearBytes(t, filename), &upgraded) != nil || upgraded.SchemaVersion != historySchemaVersion || validateClearState(&upgraded) != nil {
				t.Fatal("invalid v4 migration")
			}
			assertLoadedHistory(t, s)
			for _, migration := range []struct {
				version int
				suffix  string
			}{
				{2, ".before-feature-expansion.bak"}, {3, ".before-local-actions.bak"},
			} {
				if version < migration.version {
					assertHistoryBytes(t, filename+migration.suffix, original)
				}
			}
			stopHistoryWriter(t, s)
			restarted, err := New(dir, Options{Debounce: time.Hour})
			if err != nil {
				t.Fatal(err)
			}
			assertLoadedHistory(t, restarted)
			stopHistoryWriter(t, restarted)
		})
	}
}

func assertLoadedHistory(t *testing.T, s *Store) {
	t.Helper()
	if s.Profile.DisplayName != "Existing User" || s.Profile.ManualIPOverride != "192.0.2.10" || s.Peers["peer"].DisplayName != "Teammate" {
		t.Fatal("profile or peer history lost")
	}
	if len(s.Messages["peer"]) != 1 || s.Messages["peer"][0].Body != "hello 世界" || s.LocalEdits["peer"]["saved"].Body != "local edit" || s.DeletedMessages["peer"]["deleted"] != 123 {
		t.Fatal("message history or local overlays lost")
	}
	if s.Scheduled["job"].Body != "later" || s.Groups["team"].Group.Revision != 7 || len(s.Groups["team"].Messages) != 1 || s.Groups["team"].Outbox["control"] == nil {
		t.Fatal("schedules or group history/outbox lost")
	}
}

func TestHistoryMigrationBackupFailurePreservesOriginalAndExistingBackup(t *testing.T) {
	for _, suffix := range []string{".before-feature-expansion.bak", ".before-local-actions.bak"} {
		t.Run(suffix, func(t *testing.T) {
			dir := t.TempDir()
			filename := filepath.Join(dir, "messengerdb.json")
			original := []byte(`{"messages":{"peer":[{"id":"saved","type":"text","body":"keep"}]}}`)
			writeHistoryFixture(t, filename, original)
			backup := filename + suffix
			if err := os.Mkdir(backup, 0700); err != nil {
				t.Fatal(err)
			}
			if s, err := New(dir, Options{}); err == nil || s != nil {
				t.Fatal("backup failure ignored")
			}
			assertHistoryBytes(t, filename, original)
			// An incomplete old backup must never be accepted or overwritten.
			if err := os.Remove(backup); err != nil {
				t.Fatal(err)
			}
			writeHistoryFixture(t, backup, []byte("{partial"))
			if s, err := New(dir, Options{}); err == nil || s != nil {
				t.Fatal("incomplete backup accepted")
			}
			assertHistoryBytes(t, backup, []byte("{partial"))
			assertHistoryBytes(t, filename, original)
		})
	}
}

func TestHistoryFailedReloadBlocksFlushAndShutdownWithoutMutatingState(t *testing.T) {
	for _, original := range []string{"{broken", `{"schemaVersion":99}`} {
		t.Run(original, func(t *testing.T) {
			s, err := New(t.TempDir(), Options{Debounce: time.Hour})
			if err != nil {
				t.Fatal(err)
			}
			s.Messages["peer"] = []*domain.MessagePayload{{ID: "in-memory", Body: "keep", Type: "text"}}
			writeHistoryFixture(t, s.DataFile, []byte(original))
			if err := s.LoadFromDisk(); err == nil {
				t.Fatal("reload unexpectedly succeeded")
			}
			if s.Messages["peer"][0].ID != "in-memory" {
				t.Fatal("failed load partially applied state")
			}
			if err := s.PersistenceWriter.FlushAtomic(); err == nil {
				t.Fatal("write after failed reload allowed")
			}
			s.NotifySave()
			stopHistoryWriter(t, s)
			assertHistoryBytes(t, s.DataFile, []byte(original))
		})
	}
}

func TestHistoryExplicitRecoveryFromCompatibleBackup(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "messengerdb.json")
	damaged := []byte("{damaged original")
	good := []byte(`{"schemaVersion":3,"messages":{"peer":[{"id":"restored","type":"text","body":"recovered"}]}}`)
	writeHistoryFixture(t, filename, damaged)
	if s, err := New(dir, Options{}); err == nil || s != nil {
		t.Fatal("expected startup failure")
	}
	// Model deliberate operator recovery in a temporary fixture, with the app
	// closed and original bytes preserved separately. No automatic reset exists.
	preserved := filename + ".operator-preserved"
	writeHistoryFixture(t, preserved, damaged)
	writeHistoryFixture(t, filename, good)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Messages["peer"]) != 1 || s.Messages["peer"][0].ID != "restored" {
		t.Fatal("backup did not restore history")
	}
	stopHistoryWriter(t, s)
	restarted, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	stopHistoryWriter(t, restarted)
	assertHistoryBytes(t, preserved, damaged)
}

func TestHistoryRestoredFileRequiresSuccessfulReloadBeforeWriting(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "messengerdb.json")
	good := []byte(`{"schemaVersion":3,"messages":{"peer":[{"id":"restored","type":"text","body":"safe"}]}}`)
	writeHistoryFixture(t, filename, good)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopHistoryWriter(t, s) })
	writeHistoryFixture(t, filename, []byte("{broken"))
	if err := s.LoadFromDisk(); err == nil {
		t.Fatal("expected load failure")
	}
	writeHistoryFixture(t, filename, good)
	if err := s.PersistenceWriter.FlushAtomic(); err == nil {
		t.Fatal("restoring bytes alone cleared the failed-load guard")
	}
	assertHistoryBytes(t, filename, good)
	if err := s.LoadFromDisk(); err != nil {
		t.Fatal(err)
	}
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal("successful explicit reload did not unblock persistence", err)
	}
}

func TestHistoryExistingMigrationBackupIsNeverReplaced(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "messengerdb.json")
	original := []byte(`{"schemaVersion":2,"messages":{}}`)
	previous := []byte(`{"schemaVersion":2,"messages":{"older":[]}}`)
	writeHistoryFixture(t, filename, original)
	writeHistoryFixture(t, filename+".before-local-actions.bak", previous)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	stopHistoryWriter(t, s)
	assertHistoryBytes(t, filename+".before-local-actions.bak", previous)
}

func TestHistoryFailedDecodeDoesNotPartiallyApplySnapshot(t *testing.T) {
	s := &Store{DataFile: filepath.Join(t.TempDir(), "messengerdb.json"), State: domain.State{Profile: domain.Profile{DisplayName: "Keep"}}}
	writeHistoryFixture(t, s.DataFile, []byte(`{"schemaVersion":3,"profile":{"displayName":"Replace"},"messages":123}`))
	before := s.Profile
	if err := s.LoadFromDisk(); err == nil {
		t.Fatal("typed decode failure ignored")
	}
	if !reflect.DeepEqual(s.Profile, before) {
		t.Fatal("failed decode applied profile")
	}
	if s.PersistenceWriter != nil {
		t.Fatal("loader started a writer")
	}
}
