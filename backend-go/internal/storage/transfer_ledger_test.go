package storage

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestResumeIndependentPauseOrderingAndTerminalCancel(t *testing.T) {
	s, r := resumeFixture(t, []byte("test"))
	id := r.Descriptor.ID
	c := resumeOpen(t, s, id)
	control := func(actor, counter, action string) {
		t.Helper()
		if _, err := s.ApplyTransferControl(id, actor, domain.TransferControl{Counter: counter, Operation: strings.Repeat(counter, 32), Action: action}); err != nil {
			t.Fatal(err)
		}
	}
	control(r.Descriptor.Sender, "1", "pause")
	control(r.Descriptor.Recipient, "1", "pause")
	control(r.Descriptor.Sender, "2", "resume")
	if err := s.SetTransferState(id, "active", ""); err == nil {
		t.Fatal("sender overrode recipient pause")
	}
	if err := c.WriteChunk(0, []byte("test"), resumeHash([]byte("test"))); err == nil {
		t.Fatal("paused transfer wrote bytes")
	}
	control(r.Descriptor.Recipient, "2", "resume")
	control(r.Descriptor.Sender, "1", "pause") // Stale event must not restore pause.
	if err := s.SetTransferState(id, "active", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.ApplyTransferControl(id, r.Descriptor.Sender, domain.TransferControl{Counter: "2", Operation: strings.Repeat("2", 32), Action: "pause"}); err == nil {
		t.Fatal("conflicting revision accepted")
	}
	if _, err := s.ApplyTransferControl(id, "stranger", domain.TransferControl{Counter: "3", Operation: strings.Repeat("3", 32), Action: "cancel"}); err == nil {
		t.Fatal("unauthorized cancel accepted")
	}
	control(r.Descriptor.Recipient, "3", "cancel")
	if err := c.WriteChunk(0, []byte("test"), resumeHash([]byte("test"))); err == nil {
		t.Fatal("cancelled transfer wrote bytes")
	}
	c.Close()
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(s)
	if err = s.SetTransferState(id, "active", ""); err == nil {
		t.Fatal("restart revived cancelled transfer")
	}
	if result, err := s.ApplyTransferControl(id, r.Descriptor.Recipient, domain.TransferControl{Counter: "4", Operation: strings.Repeat("4", 32), Action: "resume"}); err != nil || result != "cancelled" {
		t.Fatalf("terminal result %s %v", result, err)
	}
}

func TestResumeMigrationPreservesExactV8AndFailure(t *testing.T) {
	for _, mode := range []string{"success", "backup-conflict", "replace-failure", "invalid-ledger"} {
		t.Run(mode, func(t *testing.T) {
			s, _ := resumeFixture(t, nil)
			stopClearStore(s)
			b, err := os.ReadFile(s.DataFile)
			if err != nil {
				t.Fatal(err)
			}
			var d map[string]any
			if err = json.Unmarshal(b, &d); err != nil {
				t.Fatal(err)
			}
			d["schemaVersion"] = 8
			delete(d, "transfers")
			if mode == "invalid-ledger" {
				d["schemaVersion"] = 9
				d["transfers"] = map[string]any{"version": 99}
			}
			original, _ := json.MarshalIndent(d, "", "   ")
			if err = os.WriteFile(s.DataFile, original, 0600); err != nil {
				t.Fatal(err)
			}
			backup := s.DataFile + ".before-resumable-transfers-v9.bak"
			if mode == "backup-conflict" {
				os.WriteFile(backup, []byte("keep this too"), 0600)
			}
			options := Options{Debounce: time.Hour}
			if mode == "replace-failure" {
				options.HistoryIOFault = func(stage string) error {
					if stage == "rename" {
						return fmt.Errorf("injected")
					}
					return nil
				}
			}
			reopened, err := New(filepath.Dir(s.DataFile), options)
			if mode != "success" {
				if err == nil || reopened != nil {
					t.Fatal("unsafe startup")
				}
				assertHistoryBytes(t, s.DataFile, original)
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			defer stopClearStore(reopened)
			assertHistoryBytes(t, backup, original)
			current, _ := os.ReadFile(s.DataFile)
			var upgraded historySnapshot
			if json.Unmarshal(current, &upgraded) != nil || upgraded.SchemaVersion != 9 || upgraded.Transfers.Validate() != nil {
				t.Fatal("invalid migration")
			}
		})
	}
}

func TestResumeLimitsAndOwnedOrphanPreservation(t *testing.T) {
	s, r := resumeFixture(t, []byte("test"))
	defer stopClearStore(s)
	if err := s.SetTransferBudget(3); err != nil {
		t.Fatal(err)
	}
	if err := s.SetTransferState(r.Descriptor.ID, "active", ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenTransferReceive(r.Descriptor.ID); err == nil {
		t.Fatal("budget was not enforced before bytes")
	}
	if err := s.SetTransferBudget(4); err != nil {
		t.Fatal(err)
	}
	part, _, _ := s.transferPaths(r.Descriptor.ID)
	original := []byte("orphan preserve")
	if err := os.WriteFile(part, original, 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := s.OpenTransferReceive(r.Descriptor.ID); err == nil {
		t.Fatal("orphan adopted")
	}
	assertHistoryBytes(t, part, original)
	r.Descriptor.ID = strings.Repeat("1", 32)
	if err := s.CreateTransfer(r); err != nil {
		t.Fatal(err)
	}
	r.Descriptor.ID = strings.Repeat("2", 32)
	if err := s.CreateTransfer(r); err == nil {
		t.Fatal("per-peer limit not enforced")
	}
}

func TestCancelledReceiveCanExplicitlyDiscardOnlyItsVerifiedPartial(t *testing.T) {
	data := []byte("saved partial data")
	s, r := resumeFixture(t, data)
	defer stopClearStore(s)
	c := resumeOpen(t, s, r.Descriptor.ID)
	chunk := data[:5]
	if err := c.WriteChunk(0, chunk, resumeHash(chunk)); err != nil {
		t.Fatal(err)
	}
	if err := c.Close(); err != nil {
		t.Fatal(err)
	}
	if err := s.DiscardTransferPartial(r.Descriptor.ID, r.Peer); err == nil {
		t.Fatal("discard allowed before terminal cancellation")
	}
	_, err := s.ApplyTransferControl(r.Descriptor.ID, r.Descriptor.Recipient, domain.TransferControl{Counter: "1", Operation: strings.Repeat("a", 32), Action: "cancel"})
	if err != nil {
		t.Fatal(err)
	}
	if err = s.DiscardTransferPartial(r.Descriptor.ID, r.Peer); err != nil {
		t.Fatal(err)
	}
	part, checkpoint, _ := s.transferPaths(r.Descriptor.ID)
	for _, path := range []string{part, checkpoint} {
		if _, err = os.Stat(path); !os.IsNotExist(err) {
			t.Fatalf("discard retained %s", filepath.Base(path))
		}
	}
	if err = s.DiscardTransferPartial(r.Descriptor.ID, r.Peer); err != nil {
		t.Fatal("repeated discard is not idempotent", err)
	}
}

func TestSenderConfirmedProgressAndControlOutcomeSurviveRestart(t *testing.T) {
	s, received := resumeFixture(t, []byte("progress"))
	desc := received.Descriptor
	desc.ID = strings.Repeat("9", 32)
	desc.MessageID = "outgoing-file"
	desc.Occurrence = strings.Repeat("8", 32)
	outgoing := domain.TransferRecord{Descriptor: desc, Owner: desc.Sender, Peer: desc.Recipient, Direction: "send", State: "interrupted"}
	if err := s.CreateTransfer(outgoing); err != nil {
		t.Fatal(err)
	}
	prefix := []byte("prog")
	if err := s.SaveConfirmedTransferProgress(desc.ID, int64(len(prefix)), resumeHash(prefix)); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveConfirmedTransferProgress(desc.ID, 2, resumeHash(prefix[:2])); err == nil {
		t.Fatal("sender checkpoint moved backwards")
	}
	control, err := s.TransferControl(desc.ID, desc.Sender, "pause")
	if err != nil {
		t.Fatal(err)
	}
	if err = s.SetTransferControlError(desc.ID, desc.Sender, control.Counter, "offline"); err != nil {
		t.Fatal(err)
	}
	if views := s.ResumableTransferViews(desc.Recipient); len(views) != 1 || views[0].ConfirmedBytes != 4 || views[0].ControlStatus != "not-confirmed" {
		t.Fatalf("unexpected transfer view: %+v", views)
	}
	if err = s.ConfirmTransferControl(desc.ID, desc.Sender, control.Counter); err != nil {
		t.Fatal(err)
	}
	if views := s.ResumableTransferViews(desc.Recipient); len(views) != 1 || views[0].ControlStatus != "confirmed" {
		t.Fatalf("control was not confirmed: %+v", views)
	}
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	s, err = New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(s)
	views := s.ResumableTransferViews(desc.Recipient)
	if len(views) != 1 || views[0].ConfirmedBytes != 4 || views[0].ControlStatus != "confirmed" || !views[0].Paused {
		t.Fatalf("restart lost progress/control: %+v", views)
	}
}
