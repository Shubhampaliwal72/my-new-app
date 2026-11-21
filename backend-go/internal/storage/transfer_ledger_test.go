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

func outgoingResumeFixture(t *testing.T, dir string) (*Store, domain.TransferRecord) {
	t.Helper()
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	sender := "device-v1-" + strings.Repeat("a", 64)
	receiver := "device-v1-" + strings.Repeat("b", 64)
	desc := domain.TransferDescriptor{ID: strings.Repeat("1", 32), Sender: sender, Recipient: receiver, Pairing: strings.Repeat("2", 64), MessageID: "outgoing-file", Occurrence: strings.Repeat("3", 32), Conversation: domain.DirectPinConversation(sender, receiver), File: domain.FileAttachment{ID: strings.Repeat("4", 32), Name: "test.bin", Type: "application/octet-stream", Size: 4, SHA256: resumeHash([]byte("data"))}}
	r := domain.TransferRecord{Descriptor: desc, Owner: sender, Peer: receiver, Direction: "send", State: "interrupted"}
	if err = s.CreateTransfer(r); err != nil {
		stopClearStore(s)
		t.Fatal(err)
	}
	return s, r
}

func TestExplicitWholeFileCompatibilityChoiceOnlyBeforeAnyProgress(t *testing.T) {
	dir := t.TempDir()
	s, r := outgoingResumeFixture(t, dir)
	rows := s.ResumableTransferViews(r.Peer)
	if len(rows) != 1 || rows[0].CanSendFromStart {
		t.Fatalf("compatibility mode must not be offered before protocol evidence: %+v", rows)
	}
	if err := s.SelectTransferFromBeginning(r.Descriptor.ID, r.Peer); err == nil {
		t.Fatal("whole-file compatibility mode was selectable without explicit protocol-unavailable evidence")
	}
	if err := s.OfferWholeFileCompatibility(r.Descriptor.ID); err != nil {
		t.Fatal(err)
	}
	rows = s.ResumableTransferViews(r.Peer)
	if len(rows) != 1 || !rows[0].CanSendFromStart {
		t.Fatalf("unsupported peer should enable the explicit compatibility choice: %+v", rows)
	}
	if err := s.SelectTransferFromBeginning(r.Descriptor.ID, r.Peer); err != nil {
		t.Fatal(err)
	}
	selected, _ := s.Transfer(r.Descriptor.ID)
	if selected.Mode != "from-beginning" {
		t.Fatalf("compatibility choice was not persisted: %+v", selected)
	}
	if err := s.TouchTransferAttempt(r.Descriptor.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.TransferControl(r.Descriptor.ID, selected.Descriptor.Sender, "cancel"); err == nil {
		t.Fatal("active whole-file send accepted an unsupported cancellation claim")
	}
	if result, err := s.ApplyTransferControl(r.Descriptor.ID, selected.Descriptor.Recipient, domain.TransferControl{Counter: "1", Operation: strings.Repeat("9", 32), Action: "cancel"}); err != nil || result != "whole-file-send-active" {
		t.Fatalf("remote cancel while legacy send active = %q, %v", result, err)
	}
	if current, _ := s.Transfer(r.Descriptor.ID); current.State != "active" {
		t.Fatalf("active whole-file transfer changed state after cancel: %+v", current)
	}
	if err := s.SetTransferState(r.Descriptor.ID, "interrupted", ""); err != nil {
		t.Fatal(err)
	}
	stopClearStore(s)
	s, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(s)
	selected, ok := s.Transfer(r.Descriptor.ID)
	if !ok || selected.Mode != "from-beginning" || !s.ResumableTransferViews(r.Peer)[0].CanSendFromStart {
		t.Fatalf("compatibility choice did not survive restart: %+v", selected)
	}
	if err = s.SelectTransferFromBeginning(r.Descriptor.ID, r.Peer); err != nil {
		t.Fatalf("whole-file retry should be idempotently selectable after interruption: %v", err)
	}

	otherDir := t.TempDir()
	other, progressRecord := outgoingResumeFixture(t, otherDir)
	defer stopClearStore(other)
	if err = other.OfferWholeFileCompatibility(progressRecord.Descriptor.ID); err != nil {
		t.Fatal(err)
	}
	if err = other.SaveConfirmedTransferProgress(progressRecord.Descriptor.ID, 1, resumeHash([]byte("d"))); err != nil {
		t.Fatal(err)
	}
	if err = other.SelectTransferFromBeginning(progressRecord.Descriptor.ID, progressRecord.Peer); err == nil {
		t.Fatal("whole-file resend was allowed after receiver-confirmed progress")
	}
}

func TestTransferCancelAndPublicationRaceHasSingleDurableWinner(t *testing.T) {
	for i := 0; i < 20; i++ {
		s, r := resumeFixture(t, []byte("race"))
		start := make(chan struct{})
		publish := make(chan error, 1)
		cancel := make(chan struct {
			result string
			err    error
		}, 1)
		go func() { <-start; publish <- s.MarkTransferPublishing(r.Descriptor.ID) }()
		go func() {
			<-start
			result, err := s.ApplyTransferControl(r.Descriptor.ID, r.Descriptor.Sender, domain.TransferControl{Counter: "1", Operation: strings.Repeat("a", 32), Action: "cancel"})
			cancel <- struct {
				result string
				err    error
			}{result, err}
		}()
		close(start)
		publishErr := <-publish
		cancelResult := <-cancel
		if cancelResult.err != nil {
			t.Fatal(cancelResult.err)
		}
		final, ok := s.Transfer(r.Descriptor.ID)
		if !ok {
			t.Fatal("transfer disappeared")
		}
		switch {
		case publishErr == nil:
			if final.State != "publishing" || !final.PublishIntent || cancelResult.result != "already-publishing" {
				t.Fatalf("publication winner was changed by late cancel: publish=%v cancel=%+v final=%+v", publishErr, cancelResult, final)
			}
		case final.State == "cancelled":
			if final.PublishIntent || cancelResult.result != "applied" {
				t.Fatalf("cancel winner entered publication: cancel=%+v final=%+v", cancelResult, final)
			}
		default:
			t.Fatalf("invalid concurrent terminal state: publish=%v cancel=%+v final=%+v", publishErr, cancelResult, final)
		}
		stopClearStore(s)
	}
}

func TestGroupTransferCancelRaceDoesNotInsertAfterCancellation(t *testing.T) {
	cancelWins, publicationWins := 0, 0
	for i := 0; i < 100; i++ {
		s, err := New(t.TempDir(), Options{Debounce: time.Hour})
		if err != nil {
			t.Fatal(err)
		}
		sender := "device-v1-" + strings.Repeat("a", 64)
		recipient := "device-v1-" + strings.Repeat("b", 64)
		groupID := fmt.Sprintf("group-%03d", i)
		messageID := fmt.Sprintf("group-file-%03d", i)
		attachment := domain.FileAttachment{ID: fmt.Sprintf("%032x", i+1), Name: "group.bin", Type: "application/octet-stream", Size: 4, SHA256: resumeHash([]byte("data"))}
		descriptor := domain.TransferDescriptor{
			ID: fmt.Sprintf("%032x", i+101), Sender: sender, Recipient: recipient,
			Pairing: strings.Repeat("d", 64), MessageID: messageID,
			Occurrence: fmt.Sprintf("%032x", i+201), Conversation: groupID,
			GroupRevision: "1", File: attachment,
		}
		record := domain.TransferRecord{Descriptor: descriptor, Owner: recipient, Peer: "group:" + groupID, Direction: "receive", State: "interrupted"}
		if err := s.CreateTransfer(record); err != nil {
			stopClearStore(s)
			t.Fatal(err)
		}
		if err := s.SetTransferState(descriptor.ID, "active", ""); err != nil {
			stopClearStore(s)
			t.Fatal(err)
		}
		groupMessage := domain.GroupMessage{ID: messageID, GroupID: groupID, SenderID: sender, FileAttachment: &attachment}
		if !s.PutGroupRecord(domain.GroupRecord{
			Group:  domain.Group{ID: groupID, Revision: 1, Members: []domain.GroupMember{{ID: sender, DeviceID: sender}, {ID: recipient, DeviceID: recipient}}},
			SelfID: recipient, Messages: []domain.GroupMessage{}, Outbox: map[string]*domain.MessagePayload{},
		}) {
			stopClearStore(s)
			t.Fatal("could not create isolated group fixture")
		}

		cancelOutcome := struct {
			result string
			err    error
		}{}
		var publishErr error
		if i%2 == 0 {
			start := make(chan struct{})
			publish := make(chan error, 1)
			cancel := make(chan struct {
				result string
				err    error
			}, 1)
			go func() { <-start; publish <- s.MarkTransferPublishing(descriptor.ID) }()
			go func() {
				<-start
				result, err := s.ApplyTransferControl(descriptor.ID, sender, domain.TransferControl{Counter: "1", Operation: strings.Repeat("a", 32), Action: "cancel"})
				cancel <- struct {
					result string
					err    error
				}{result, err}
			}()
			close(start)
			publishErr = <-publish
			cancelOutcome = <-cancel
		} else {
			// Force the opposite ordering so the late-cancel/publication-wins
			// branch is covered even when scheduler timing always favors cancel.
			publishErr = s.MarkTransferPublishing(descriptor.ID)
			cancelOutcome.result, cancelOutcome.err = s.ApplyTransferControl(descriptor.ID, sender, domain.TransferControl{Counter: "1", Operation: strings.Repeat("a", 32), Action: "cancel"})
		}
		cancelResult := cancelOutcome
		if cancelResult.err != nil {
			stopClearStore(s)
			t.Fatal(cancelResult.err)
		}
		if publishErr != nil {
			cancelWins++
			final, ok := s.Transfer(descriptor.ID)
			stored, _ := s.GetGroupRecord(groupID)
			if !ok || final.State != "cancelled" || cancelResult.result != "applied" || len(stored.Messages) != 0 {
				stopClearStore(s)
				t.Fatalf("cancel winner inserted or revived group message: publish=%v cancel=%+v transfer=%+v messages=%d", publishErr, cancelResult, final, len(stored.Messages))
			}
			stopClearStore(s)
			continue
		}
		if cancelResult.result != "already-publishing" {
			stopClearStore(s)
			t.Fatalf("late cancellation was not rejected: %+v", cancelResult)
		}
		publicationWins++
		if !s.InsertGroupMessage(groupID, groupMessage, nil) {
			stopClearStore(s)
			t.Fatal("publishing transfer could not insert its authorized group message")
		}
		wire := domain.MessagePayload{
			ID: messageID, Type: "FILE", AuthenticatedDeviceID: sender, TargetDeviceID: recipient,
			FileAttachment: &attachment,
			GroupEnvelope:  &domain.GroupEnvelope{Kind: "message", GroupID: groupID, Revision: 1, ActorID: sender, RecipientID: recipient, Message: &groupMessage},
		}
		if err := s.CompleteGroupTransfer(descriptor.ID, wire); err != nil {
			stopClearStore(s)
			t.Fatalf("group history did not finalize after publication won: %v", err)
		}
		final, ok := s.Transfer(descriptor.ID)
		stored, _ := s.GetGroupRecord(groupID)
		if !ok || final.State != "completed" || len(stored.Messages) != 1 || stored.Messages[0].ID != messageID {
			stopClearStore(s)
			t.Fatalf("published group transfer did not complete consistently: transfer=%+v messages=%+v", final, stored.Messages)
		}
		stopClearStore(s)
	}
	if cancelWins == 0 || publicationWins == 0 {
		t.Fatalf("race did not exercise both durable winners: cancel=%d publication=%d", cancelWins, publicationWins)
	}
}

func TestConcurrentTransferCheckpointsRemainIsolated(t *testing.T) {
	s, first := resumeFixture(t, []byte("first"))
	defer stopClearStore(s)
	second := first
	second.Descriptor.ID = strings.Repeat("5", 32)
	second.Descriptor.Occurrence = strings.Repeat("6", 32)
	second.Descriptor.MessageID = "second-file"
	second.Descriptor.Sender = "device-v1-" + strings.Repeat("c", 64)
	second.Descriptor.Pairing = strings.Repeat("8", 64)
	second.Descriptor.Conversation = domain.DirectPinConversation(second.Descriptor.Sender, second.Descriptor.Recipient)
	second.Descriptor.File.ID = strings.Repeat("7", 32)
	second.Descriptor.File.Name = "second.bin"
	second.Descriptor.File.SHA256 = resumeHash([]byte("later"))
	second.Peer = second.Descriptor.Sender
	if err := s.CreateTransfer(second); err != nil {
		t.Fatal(err)
	}
	checkpoints := make([]domain.TransferCheckpoint, 2)
	records := []domain.TransferRecord{first, second}
	for i, record := range records {
		if err := s.SetTransferState(record.Descriptor.ID, "active", ""); err != nil {
			t.Fatal(err)
		}
		checkpoint, err := s.OpenTransferReceive(record.Descriptor.ID)
		if err != nil {
			t.Fatal(err)
		}
		checkpoints[i] = checkpoint
	}
	chunks := [][]byte{[]byte("first"), []byte("later")}
	errs := make(chan error, len(chunks))
	start := make(chan struct{})
	for i := range chunks {
		go func(i int) {
			<-start
			errs <- checkpoints[i].WriteChunk(0, chunks[i], resumeHash(chunks[i]))
		}(i)
	}
	close(start)
	for range chunks {
		if err := <-errs; err != nil {
			t.Fatal(err)
		}
	}
	for i, checkpoint := range checkpoints {
		offset, digest := checkpoint.Progress()
		if offset != int64(len(chunks[i])) || digest != resumeHash(chunks[i]) {
			t.Fatalf("transfer checkpoint %d crossed another transfer: offset=%d hash=%s", i, offset, digest)
		}
		if err := checkpoint.Close(); err != nil {
			t.Fatal(err)
		}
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
