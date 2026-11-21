package storage

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const transferCrashHelperEnv = "LYMORA_TRANSFER_PROCESS_RESTART_HELPER"

// The helper intentionally exits without closing the store or transfer session.
// This exercises durable file/checkpoint recovery after abrupt process exit;
// it is not a physical power-loss durability test.
func TestTransferProcessRestartHelper(t *testing.T) {
	if os.Getenv(transferCrashHelperEnv) != "1" {
		return
	}
	dir := os.Getenv("LYMORA_TRANSFER_PROCESS_RESTART_DIR")
	store, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	sender := "device-v1-" + strings.Repeat("a", 64)
	recipient := "device-v1-" + strings.Repeat("b", 64)
	data := []byte("abcdef")
	record := domain.TransferRecord{Descriptor: domain.TransferDescriptor{
		ID: strings.Repeat("c", 32), Sender: sender, Recipient: recipient,
		Pairing: strings.Repeat("d", 64), MessageID: "restart-file",
		Occurrence: strings.Repeat("e", 32), Conversation: domain.DirectPinConversation(sender, recipient),
		File: domain.FileAttachment{ID: strings.Repeat("f", 32), Name: "restart.bin", Type: "application/octet-stream", Size: int64(len(data)), SHA256: resumeHash(data)},
	}, Owner: recipient, Peer: sender, Direction: "receive", State: "interrupted"}
	if err = store.CreateTransfer(record); err != nil {
		t.Fatal(err)
	}
	if err = store.SetTransferState(record.Descriptor.ID, "active", ""); err != nil {
		t.Fatal(err)
	}
	checkpoint, err := store.OpenTransferReceive(record.Descriptor.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = checkpoint.WriteChunk(0, data[:3], resumeHash(data[:3])); err != nil {
		t.Fatal(err)
	}
	os.Exit(0) // Deliberately bypass deferred closes and writer shutdown.
}

func TestTransferCheckpointRecoversAfterAbruptProcessExit(t *testing.T) {
	dir := t.TempDir()
	cmd := exec.Command(os.Args[0], "-test.run=^TestTransferProcessRestartHelper$")
	cmd.Env = append(os.Environ(), transferCrashHelperEnv+"=1", "LYMORA_TRANSFER_PROCESS_RESTART_DIR="+dir)
	if output, err := cmd.CombinedOutput(); err != nil {
		t.Fatalf("isolated writer process failed: %v\n%s", err, output)
	}

	store, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(store)
	id := strings.Repeat("c", 32)
	record, ok := store.Transfer(id)
	if !ok || record.State != "interrupted" {
		t.Fatalf("restart should require explicit resume, record=%+v exists=%v", record, ok)
	}
	if _, err = store.OpenTransferReceive(id); err == nil {
		t.Fatal("recovery resumed network transfer without explicit user action")
	}
	if err = store.SetTransferState(id, "active", ""); err != nil {
		t.Fatal(err)
	}
	checkpoint, err := store.OpenTransferReceive(id)
	if err != nil {
		t.Fatal(err)
	}
	defer checkpoint.Close()
	if offset, digest := checkpoint.Progress(); offset != 3 || digest != resumeHash([]byte("abc")) {
		t.Fatalf("durable prefix was not recovered: offset=%d digest=%s", offset, digest)
	}
	if err = checkpoint.WriteChunk(3, []byte("def"), resumeHash([]byte("def"))); err != nil {
		t.Fatal(err)
	}
	if offset, digest := checkpoint.Progress(); offset != 6 || digest != resumeHash([]byte("abcdef")) {
		t.Fatalf("resumed content mismatch: offset=%d digest=%s", offset, digest)
	}
	part, _, err := store.transferPaths(id)
	if err != nil {
		t.Fatal(err)
	}
	if info, statErr := os.Stat(filepath.Clean(part)); statErr != nil || info.Size() != 6 {
		t.Fatalf("recovered partial is missing or incomplete: info=%v err=%v", info, statErr)
	}
}
