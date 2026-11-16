package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/storage"
)

// Re-execute this test binary so main's stdout, exits and data-directory lock
// are exercised together, without starting Electron or an installed profile.
func TestHistoryStartupHelper(t *testing.T) {
	if os.Getenv("LYMORA_TEST_HISTORY_STARTUP") != "1" {
		return
	}
	main()
	os.Exit(0)
}

func TestHistoryStartupRejectsUnsafeHistoryBeforeReadiness(t *testing.T) {
	executable, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	for _, fixture := range []struct{ name, history, code string }{
		{"corrupt", "{private broken original", "HISTORY_UNREADABLE"},
		{"future", `{"schemaVersion":99,"futureOnlyData":"private-future-history"}`, "HISTORY_SCHEMA_UNSUPPORTED"},
	} {
		t.Run(fixture.name, func(t *testing.T) {
			dir := t.TempDir()
			filename := filepath.Join(dir, "messengerdb.json")
			original := []byte(fixture.history)
			if err := os.WriteFile(filename, original, 0600); err != nil {
				t.Fatal(err)
			}
			for restart := 0; restart < 2; restart++ {
				ctx, cancel := context.WithTimeout(context.Background(), 8*time.Second)
				command := exec.CommandContext(ctx, executable, "-test.run=^TestHistoryStartupHelper$")
				command.Env = append(os.Environ(), "LYMORA_TEST_HISTORY_STARTUP=1", "LYMORA_MANAGED=1", "DATA_DIR="+dir)
				seed := base64.StdEncoding.EncodeToString(make([]byte, 32)) // Temporary test identity only.
				command.Stdin = strings.NewReader(`{"version":1,"seed":"` + seed + "\"}\n")
				output, runErr := command.CombinedOutput()
				cancel()
				if runErr != nil {
					t.Fatalf("startup did not stop cleanly: %v\n%s", runErr, output)
				}
				if !bytes.Contains(output, []byte("LYMORA_START_ERROR "+fixture.code)) || bytes.Contains(output, []byte("LYMORA_READY")) {
					t.Fatalf("incorrect startup result: %s", output)
				}
				if bytes.Contains(output, []byte("private")) || bytes.Contains(output, []byte(seed)) {
					t.Fatal("startup exposed history or identity material")
				}
				actual, err := os.ReadFile(filename)
				if err != nil || !bytes.Equal(actual, original) {
					t.Fatal("failed startup changed original history")
				}
				if _, err := os.Stat(filepath.Join(dir, "trust-v1.json")); !os.IsNotExist(err) {
					t.Fatal("security initialized after history load failure")
				}
				lock, err := storage.LockDataDirectory(dir)
				if err != nil {
					t.Fatal("failed startup left storage locked")
				}
				lock.Close()
			}
		})
	}
}

func TestHistoryEngineCompositionReturnsNoEngineOnStorageFailure(t *testing.T) {
	dir := t.TempDir()
	if err := os.WriteFile(filepath.Join(dir, "messengerdb.json"), []byte("{broken"), 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	e, err := wire(ctx, config.New("history safety test", config.WithDataDir(dir)))
	if err == nil || e != nil {
		t.Fatal("unsafe history produced a usable engine")
	}
}
