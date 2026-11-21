package storage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func resumeHash(b []byte) string { v := sha256.Sum256(b); return hex.EncodeToString(v[:]) }
func resumeFixture(t *testing.T, data []byte) (*Store, domain.TransferRecord) {
	t.Helper()
	s, err := New(t.TempDir(), Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	sender, receiver := "device-v1-"+strings.Repeat("a", 64), "device-v1-"+strings.Repeat("b", 64)
	r := domain.TransferRecord{Descriptor: domain.TransferDescriptor{ID: strings.Repeat("c", 32), Sender: sender, Recipient: receiver, Pairing: strings.Repeat("d", 64), MessageID: "file-one", Occurrence: strings.Repeat("e", 32), Conversation: domain.DirectPinConversation(sender, receiver), File: domain.FileAttachment{ID: strings.Repeat("f", 32), Name: "test.bin", Type: "application/octet-stream", Size: int64(len(data)), SHA256: resumeHash(data)}}, Owner: receiver, Peer: sender, Direction: "receive", State: "interrupted"}
	if err = s.CreateTransfer(r); err != nil {
		stopClearStore(s)
		t.Fatal(err)
	}
	return s, r
}
func resumeOpen(t *testing.T, s *Store, id string) domain.TransferCheckpoint {
	t.Helper()
	if err := s.SetTransferState(id, "active", ""); err != nil {
		t.Fatal(err)
	}
	r, err := s.OpenTransferReceive(id)
	if err != nil {
		t.Fatal(err)
	}
	return r
}

func TestResumeCheckpointPersistsPrefixAcrossRestart(t *testing.T) {
	data := bytes.Repeat([]byte("xyz"), 500000)
	s, r := resumeFixture(t, data)
	id := r.Descriptor.ID
	c := resumeOpen(t, s, id)
	chunk := data[:domain.TransferChunkSize]
	if err := c.WriteChunk(0, chunk, resumeHash(chunk)); err != nil {
		t.Fatal(err)
	}
	if err := c.WriteChunk(0, chunk, resumeHash(chunk)); err != nil {
		t.Fatal("duplicate", err)
	}
	c.Close()
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(s)
	record, _ := s.Transfer(id)
	if record.State != "interrupted" {
		t.Fatal("restart automatically resumed work")
	}
	if _, err = s.OpenTransferReceive(id); err == nil {
		t.Fatal("restart did not require explicit Resume")
	}
	c = resumeOpen(t, s, id)
	defer c.Close()
	offset, prefix := c.Progress()
	if offset != int64(len(chunk)) || prefix != resumeHash(chunk) {
		t.Fatal("checkpoint lost")
	}
	tail := data[offset:]
	if err = c.WriteChunk(offset, tail, resumeHash(tail)); err != nil {
		t.Fatal(err)
	}
	if got, hash := c.Progress(); got != int64(len(data)) || hash != resumeHash(data) {
		t.Fatal("resumed bytes differ")
	}
	if int64(len(tail)) >= int64(len(data)) {
		t.Fatal("resume did not reduce payload")
	}
}

func TestResumeRejectsConflictingAndInvalidChunks(t *testing.T) {
	data := []byte("abcdef")
	s, r := resumeFixture(t, data)
	defer stopClearStore(s)
	c := resumeOpen(t, s, r.Descriptor.ID)
	defer c.Close()
	for _, test := range []struct {
		offset int64
		data   []byte
		hash   string
	}{{1, []byte("a"), resumeHash([]byte("a"))}, {0, []byte("abc"), resumeHash([]byte("bad"))}, {-1, []byte("a"), resumeHash([]byte("a"))}, {0, nil, resumeHash(nil)}} {
		if err := c.WriteChunk(test.offset, test.data, test.hash); err == nil {
			t.Fatal("invalid chunk accepted")
		}
		if n, _ := c.Progress(); n != 0 {
			t.Fatal("invalid chunk advanced checkpoint")
		}
	}
	if err := c.WriteChunk(0, data[:3], resumeHash(data[:3])); err != nil {
		t.Fatal(err)
	}
	if err := c.WriteChunk(0, []byte("xyz"), resumeHash([]byte("xyz"))); err == nil {
		t.Fatal("conflicting duplicate accepted")
	}
	if err := c.WriteChunk(2, data[2:5], resumeHash(data[2:5])); err == nil {
		t.Fatal("overlap accepted")
	}
}

func TestResumePreservesCorruptPrefixAndManifest(t *testing.T) {
	for _, kind := range []string{"prefix", "short", "manifest", "future", "identity"} {
		t.Run(kind, func(t *testing.T) {
			data := []byte("abcdef")
			s, r := resumeFixture(t, data)
			defer stopClearStore(s)
			c := resumeOpen(t, s, r.Descriptor.ID)
			if err := c.WriteChunk(0, data[:3], resumeHash(data[:3])); err != nil {
				t.Fatal(err)
			}
			c.Close()
			part, path, _ := s.transferPaths(r.Descriptor.ID)
			target := part
			corrupt := []byte("zzz")
			switch kind {
			case "short":
				corrupt = []byte("a")
			case "manifest":
				target = path
				corrupt = []byte("broken")
			case "future", "identity":
				target = path
				b, _ := os.ReadFile(path)
				corrupt = bytes.Replace(b, []byte(`"version":1`), []byte(`"version":99`), 1)
				if kind == "identity" {
					corrupt = bytes.Replace(b, []byte(r.Descriptor.Digest()), []byte(strings.Repeat("0", 64)), 1)
				}
			}
			if err := os.WriteFile(target, corrupt, 0600); err != nil {
				t.Fatal(err)
			}
			if _, err := s.OpenTransferReceive(r.Descriptor.ID); err == nil {
				t.Fatal("corrupt state reopened")
			}
			assertHistoryBytes(t, target, corrupt)
		})
	}
}

func TestResumeCheckpointFailureNeverAcknowledgesUncommittedBytes(t *testing.T) {
	for _, stage := range []string{"partial-write", "partial-sync", "checkpoint-write", "checkpoint-sync", "checkpoint-replace", "checkpoint-after-replace"} {
		t.Run(stage, func(t *testing.T) {
			data := []byte("abcdef")
			s, r := resumeFixture(t, data)
			c := resumeOpen(t, s, r.Descriptor.ID)
			s.Options.FileIOFault = func(point string) error {
				if point == "resume-"+stage {
					return errors.New("injected")
				}
				return nil
			}
			if err := c.WriteChunk(0, data[:3], resumeHash(data[:3])); err == nil {
				t.Fatal("fault ignored")
			}
			if n, _ := c.Progress(); n != 0 {
				t.Fatal("failed checkpoint acknowledged bytes")
			}
			if err := c.WriteChunk(0, data[:3], resumeHash(data[:3])); err == nil {
				t.Fatal("failed session reused")
			}
			c.Close()
			dir := filepath.Dir(s.DataFile)
			stopClearStore(s)
			s, err := New(dir, Options{Debounce: time.Hour})
			if err != nil {
				t.Fatal(err)
			}
			defer stopClearStore(s)
			c = resumeOpen(t, s, r.Descriptor.ID)
			defer c.Close()
			n, _ := c.Progress()
			want := int64(0)
			if stage == "checkpoint-after-replace" {
				want = 3
			}
			if n != want {
				t.Fatalf("offset=%d want %d", n, want)
			}
			part, _, _ := s.transferPaths(r.Descriptor.ID)
			info, err := os.Stat(part)
			if err != nil || info.Size() != want {
				t.Fatal("uncheckpointed tail was not recovered")
			}
		})
	}
}

func TestResumablePublicationRecoversDataRenameBeforeSidecar(t *testing.T) {
	data := []byte("verified publication bytes")
	s, r := resumeFixture(t, data)
	defer stopClearStore(s)
	c := resumeOpen(t, s, r.Descriptor.ID)
	if err := c.WriteChunk(0, data, resumeHash(data)); err != nil {
		t.Fatal(err)
	}
	if err := c.Close(); err != nil {
		t.Fatal(err)
	}
	if err := s.MarkTransferPublishing(r.Descriptor.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.TransferControl(r.Descriptor.ID, r.Descriptor.Recipient, "cancel"); err == nil {
		t.Fatal("local cancellation interrupted final publication")
	}
	result, err := s.ApplyTransferControl(r.Descriptor.ID, r.Descriptor.Sender, domain.TransferControl{Counter: "1", Operation: strings.Repeat("a", 32), Action: "cancel"})
	if err != nil || result != "already-publishing" {
		t.Fatalf("remote cancellation during publication = %q, %v", result, err)
	}
	s.Options.FileIOFault = func(point string) error {
		if point == "publish-metadata" {
			return errors.New("simulated stop after data rename")
		}
		return nil
	}
	if _, err := s.PublishTransferAttachment(r.Descriptor.ID); err == nil {
		t.Fatal("publication fault was ignored")
	}
	marker, err := s.publicationPath(r.Descriptor.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = os.Stat(marker); err != nil {
		t.Fatal("ownership intent missing after interrupted publication", err)
	}
	s.Options.FileIOFault = nil
	meta, err := s.PublishTransferAttachment(r.Descriptor.ID)
	if err != nil {
		t.Fatal("publication did not recover", err)
	}
	if meta.ID != r.Descriptor.File.ID || meta.SHA256 != r.Descriptor.File.SHA256 {
		t.Fatal("recovery returned a different attachment")
	}
	opened, file, err := s.OpenAttachment(meta.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	got, err := io.ReadAll(file)
	if err != nil || !bytes.Equal(got, data) || opened.SHA256 != resumeHash(data) {
		t.Fatal("recovered attachment differs from verified bytes", err)
	}
	message := &domain.MessagePayload{ID: r.Descriptor.MessageID, FileAttachment: &meta, AuthenticatedDeviceID: r.Descriptor.Sender, TargetDeviceID: r.Descriptor.Recipient}
	if err = s.CommitIncomingTransfer(r.Peer, message, r.Descriptor.ID); err != nil {
		t.Fatal("durable incoming outcome failed", err)
	}
	part, checkpoint, _ := s.transferPaths(r.Descriptor.ID)
	if _, err = os.Stat(part); !os.IsNotExist(err) {
		t.Fatal("completed staging bytes were not reclaimed")
	}
	if _, err = os.Stat(checkpoint); !os.IsNotExist(err) {
		t.Fatal("completed checkpoint was not reclaimed")
	}
	if _, err = os.Stat(marker); !os.IsNotExist(err) {
		t.Fatal("completed publication intent was not reclaimed")
	}
}

func TestPublishingTransferCanResumeAfterRestart(t *testing.T) {
	data := []byte("complete bytes before restart")
	s, r := resumeFixture(t, data)
	c := resumeOpen(t, s, r.Descriptor.ID)
	if err := c.WriteChunk(0, data, resumeHash(data)); err != nil {
		t.Fatal(err)
	}
	if err := c.Close(); err != nil {
		t.Fatal(err)
	}
	if err := s.MarkTransferPublishing(r.Descriptor.ID); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(s)
	if err = s.ResumeTransfer(r.Descriptor.ID); err != nil {
		t.Fatal("publishing intent could not be resumed", err)
	}
	c, err = s.OpenTransferReceive(r.Descriptor.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	if offset, prefix := c.Progress(); offset != int64(len(data)) || prefix != resumeHash(data) {
		t.Fatal("restart lost full verified prefix")
	}
}
