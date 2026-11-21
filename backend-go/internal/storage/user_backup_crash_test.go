package storage

import (
	"bytes"
	"errors"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const backupCrashStageEnv = "LYMORA_BACKUP_CRASH_STAGE"

// This subprocess deliberately exits at a history replacement boundary. It
// verifies restart behavior with disposable test profiles, not power-loss
// durability of the host filesystem or storage device.
func TestUserBackupAbruptRestoreHelper(t *testing.T) {
	stage := os.Getenv(backupCrashStageEnv)
	if stage == "" {
		return
	}
	dir := os.Getenv("LYMORA_BACKUP_CRASH_PROFILE")
	archivePath := os.Getenv("LYMORA_BACKUP_CRASH_ARCHIVE")
	archive, err := os.ReadFile(archivePath)
	if err != nil {
		t.Fatal(err)
	}
	store, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	store.Options.HistoryIOFault = func(current string) error {
		if current == stage {
			os.Exit(73)
		}
		return nil
	}
	_, err = store.RestoreUserBackup(archive, backupTestPassword)
	t.Fatalf("restore returned without abrupt-exit hook firing: %v", err)
}

func TestUserBackupRecoversAcrossAbruptRestoreBoundaries(t *testing.T) {
	source := userBackupStore(t)
	saveBackupFixture(t, source)
	archive, err := source.ExportUserBackup(backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	archivePath := filepath.Join(t.TempDir(), "approved-fixture.lymora")
	if err = os.WriteFile(archivePath, archive, 0600); err != nil {
		t.Fatal(err)
	}

	for _, stage := range []string{"rename", "after-rename"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			dest, createErr := New(dir, Options{Debounce: time.Hour})
			if createErr != nil {
				t.Fatal(createErr)
			}
			peer := "192.0.2.8:8890"
			if !dest.InsertMemory(peer, backupFixtureMessage("keep-before-restore")) {
				t.Fatal("could not seed current history")
			}
			if err = dest.PersistenceWriter.FlushAtomic(); err != nil {
				t.Fatal(err)
			}
			securityPaths, securityBytes := writeBackupSecurityFixture(t, dest)
			originalHistory := mustRead(t, dest.DataFile)
			stopClearStore(dest)

			cmd := exec.Command(os.Args[0], "-test.run=^TestUserBackupAbruptRestoreHelper$")
			cmd.Env = append(os.Environ(), backupCrashStageEnv+"="+stage,
				"LYMORA_BACKUP_CRASH_PROFILE="+dir,
				"LYMORA_BACKUP_CRASH_ARCHIVE="+archivePath)
			output, runErr := cmd.CombinedOutput()
			var exitErr *exec.ExitError
			if !errors.As(runErr, &exitErr) || exitErr.ExitCode() != 73 {
				t.Fatalf("restore child did not exit at %s boundary: err=%v output=%s", stage, runErr, output)
			}

			store, openErr := New(dir, Options{Debounce: time.Hour})
			if openErr != nil {
				t.Fatal(openErr)
			}
			defer stopClearStore(store)
			if !bytes.Equal(securityBytes[0], mustRead(t, securityPaths[0])) || !bytes.Equal(securityBytes[1], mustRead(t, securityPaths[1])) {
				t.Fatal("abrupt restore changed current identity/trust fixtures")
			}
			backups, globErr := filepath.Glob(filepath.Join(dir, "messengerdb.before-restore-*.bak"))
			if globErr != nil || len(backups) == 0 || !bytes.Equal(originalHistory, mustRead(t, backups[0])) {
				t.Fatalf("exact pre-restore recovery copy missing after %s exit: %v %v", stage, backups, globErr)
			}

			if stage == "rename" {
				if !bytes.Equal(originalHistory, mustRead(t, store.DataFile)) {
					t.Fatal("pre-replacement process exit changed the original history")
				}
				if _, file, openAttachmentErr := store.OpenAttachment("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"); openAttachmentErr != nil {
					t.Fatalf("published attachment was not retained for safe retry: %v", openAttachmentErr)
				} else {
					_ = file.Close()
				}
				if _, err = store.RestoreUserBackup(archive, backupTestPassword); err != nil {
					t.Fatalf("retry after interrupted pre-replacement restore failed: %v", err)
				}
			} else {
				if len(store.Messages[peer]) != 3 {
					t.Fatalf("post-replacement restart did not load merged history: %d messages", len(store.Messages[peer]))
				}
				if result, restoreErr := store.RestoreUserBackup(archive, backupTestPassword); restoreErr != nil || result.Changed {
					t.Fatalf("post-replacement retry was not idempotent: %+v %v", result, restoreErr)
				}
			}
		})
	}
}

func backupFixtureMessage(id string) *domain.MessagePayload {
	return &domain.MessagePayload{ID: id, Type: "text", Body: "current", Timestamp: 1}
}
