package bridge_test

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

type reply struct {
	OK    bool                       `json:"ok"`
	Data  map[string]json.RawMessage `json:"data"`
	Error string                     `json:"error"`
}

type helper struct {
	cmd     *exec.Cmd
	input   io.WriteCloser
	output  *bufio.Scanner
	cancel  context.CancelFunc
	stderr  bytes.Buffer
	stopped bool
}

func start(t *testing.T, directory string) *helper {
	t.Helper()
	binary := os.Getenv("S04_MLS_HELPER")
	if binary == "" {
		t.Fatal("S04_MLS_HELPER must point to the isolated research binary")
	}
	absolute, err := filepath.Abs(binary)
	if err != nil || !strings.HasSuffix(strings.ToLower(filepath.ToSlash(absolute)), "/.build/s04-mls-target/release/lymora-mls-feasibility.exe") {
		t.Fatal("not the isolated helper path")
	}
	if err := os.WriteFile(filepath.Join(directory, "S04-DISPOSABLE-ONLY"), []byte("synthetic MLS fixtures only\n"), 0600); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	h := &helper{cmd: exec.CommandContext(ctx, absolute, directory), cancel: cancel}
	h.cmd.Stderr = &h.stderr
	h.input, err = h.cmd.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	output, err := h.cmd.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	h.output = bufio.NewScanner(output)
	h.output.Buffer(make([]byte, 4096), 4*1024*1024)
	if err = h.cmd.Start(); err != nil {
		cancel()
		t.Fatal(err)
	}
	t.Cleanup(func() { h.stop(t) })
	return h
}

func (h *helper) stop(t *testing.T) {
	t.Helper()
	if h.stopped {
		return
	}
	h.stopped = true
	_ = h.input.Close()
	err := h.cmd.Wait()
	h.cancel()
	if err != nil {
		t.Errorf("research helper exit: %v (stderr bytes=%d)", err, h.stderr.Len())
	}
}

func (h *helper) call(t *testing.T, action, id string, args map[string]any, wantOK bool) map[string]json.RawMessage {
	t.Helper()
	if args == nil {
		args = make(map[string]any)
	}
	args["action"], args["id"] = action, id
	request, err := json.Marshal(args)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = h.input.Write(append(request, '\n')); err != nil {
		t.Fatal(err)
	}
	if !h.output.Scan() {
		t.Fatalf("research helper ended: %v", h.output.Err())
	}
	var response reply
	if err = json.Unmarshal(h.output.Bytes(), &response); err != nil {
		t.Fatal(err)
	}
	if response.OK != wantOK {
		t.Fatalf("%s: expected ok=%v, got ok=%v error=%s", action, wantOK, response.OK, response.Error)
	}
	return response.Data
}

func makePair(t *testing.T, h *helper) {
	t.Helper()
	h.call(t, "new", "alice", nil, true)
	h.call(t, "new", "bob", nil, true)
	h.call(t, "create", "alice", nil, true)
	kp := h.call(t, "key-package", "bob", nil, true)
	added := h.call(t, "add", "alice", map[string]any{"wire": kp["wire"]}, true)
	h.call(t, "join", "bob", map[string]any{"wire": added["welcome"]}, true)
}

func TestRealHelperRestartRetainsRatchetsAndDuplicateRejection(t *testing.T) {
	directory := t.TempDir()
	h := start(t, directory)
	makePair(t, h)
	old := h.call(t, "send", "alice", map[string]any{"text": "before restart"}, true)
	h.call(t, "receive", "bob", map[string]any{"wire": old["wire"]}, true)
	h.call(t, "save", "alice", map[string]any{"slot": "alice-checkpoint"}, true)
	h.call(t, "save", "bob", map[string]any{"slot": "bob-checkpoint"}, true)
	h.stop(t)
	h = start(t, directory)
	h.call(t, "load", "alice", map[string]any{"slot": "alice-checkpoint"}, true)
	h.call(t, "load", "bob", map[string]any{"slot": "bob-checkpoint"}, true)
	h.call(t, "receive", "bob", map[string]any{"wire": old["wire"]}, false)
	message := h.call(t, "send", "alice", map[string]any{"text": "after actual process restart"}, true)
	received := h.call(t, "receive", "bob", map[string]any{"wire": message["wire"]}, true)
	if string(received["text"]) != `"after actual process restart"` {
		t.Fatal("wrong post-restart content")
	}
	commit := h.call(t, "rotate", "alice", nil, true)
	h.call(t, "receive", "bob", map[string]any{"wire": commit["wire"]}, true)
}

func TestFailedSnapshotLoadAndCollisionNeverOverwriteFixtureBytes(t *testing.T) {
	directory := t.TempDir()
	h := start(t, directory)
	makePair(t, h)
	h.call(t, "save", "alice", map[string]any{"slot": "checkpoint"}, true)
	filename := filepath.Join(directory, "checkpoint.sealed")
	before, err := os.ReadFile(filename)
	if err != nil {
		t.Fatal(err)
	}
	h.call(t, "save", "alice", map[string]any{"slot": "checkpoint"}, false)
	h.call(t, "load", "missing", map[string]any{"slot": "absent"}, false)
	h.call(t, "load", "traversal", map[string]any{"slot": "../checkpoint"}, false)
	damaged := bytes.Clone(before)
	damaged[0] ^= 1
	if err := os.WriteFile(filepath.Join(directory, "damaged.sealed"), damaged, 0600); err != nil {
		t.Fatal(err)
	}
	h.call(t, "load", "damaged", map[string]any{"slot": "damaged"}, false)
	h.call(t, "status", "damaged", nil, false)
	for name, want := range map[string][]byte{"checkpoint": before, "damaged": damaged} {
		after, err := os.ReadFile(filepath.Join(directory, name+".sealed"))
		if err != nil || !bytes.Equal(after, want) {
			t.Fatal("failed fixture operation changed saved bytes")
		}
	}
	h.call(t, "load", "restored", map[string]any{"slot": "checkpoint"}, true)
	h.call(t, "status", "restored", nil, true)
}

func TestAbruptExitBeforeCheckpointDemonstratesDurabilityGap(t *testing.T) {
	directory := t.TempDir()
	h := start(t, directory)
	makePair(t, h)
	// Save the receiver before, then consume a message without a new snapshot.
	h.call(t, "save", "bob", map[string]any{"slot": "before-receive"}, true)
	message := h.call(t, "send", "alice", map[string]any{"text": "accepted only in memory"}, true)
	h.call(t, "receive", "bob", map[string]any{"wire": message["wire"]}, true)
	if err := h.cmd.Process.Kill(); err != nil {
		t.Fatal(err)
	}
	h.stopped = true
	if err := h.cmd.Wait(); err == nil {
		t.Fatal("expected abrupt child exit")
	}
	_ = h.input.Close()
	h.cancel()
	h = start(t, directory)
	h.call(t, "load", "bob", map[string]any{"slot": "before-receive"}, true)
	h.call(t, "receive", "bob", map[string]any{"wire": message["wire"]}, true)
	// Expected research finding: explicit snapshots alone cannot supply a
	// durable acceptance ACK or an atomic MLS-state/history/outbox transaction.
}
