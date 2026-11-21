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

func TestSharedPinTogglePersistsAndSurvivesRestart(t *testing.T) {
	s, ctx, original := sharedFixture(t, false)
	s.ProfileMu.Lock()
	s.Profile.DeviceID = ctx.Owner
	s.ProfileMu.Unlock()
	target, _, err := s.PinEvidence(ctx.Peer, "original")
	if err != nil {
		t.Fatal(err)
	}
	contexts := map[string]domain.ClearContext{ctx.Remote: ctx}
	save := domain.PinSave{PeerID: ctx.Peer, MessageID: "original", Active: true}
	if err = s.QueueSharedPin(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	view := s.PinView(ctx.Peer, "original")
	if !view.Pinned || !view.PinnedByMe || view.Count != 1 {
		t.Fatalf("pin view=%+v", view)
	}
	first := s.PendingSharedPins()
	if len(first) != 1 || first[0].Original != original || first[0].Counter != "1" {
		t.Fatalf("event=%+v", first)
	}
	if pending := s.PinView(ctx.Peer, "original"); pending.State != "pending" || pending.Confirmed != 0 || pending.Intended != 1 {
		t.Fatalf("unconfirmed pin status is inaccurate: %+v", pending)
	}
	if err = s.QueueSharedPin(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	if len(s.PendingSharedPins()) != 1 {
		t.Fatal("duplicate pin generated a second event")
	}
	if changed, e := s.MarkSharedPin(first[0], "applied"); e != nil || !changed {
		t.Fatalf("mark=%v err=%v", changed, e)
	}
	if confirmed := s.PinView(ctx.Peer, "original"); confirmed.State != "confirmed" || confirmed.Confirmed != 1 || confirmed.Intended != 1 {
		t.Fatalf("confirmed pin status is inaccurate: %+v", confirmed)
	}
	save.Active = false
	if err = s.QueueSharedPin(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	second := s.PendingSharedPins()
	if len(second) != 1 || second[0].Counter != "2" || second[0].Active {
		t.Fatalf("unpin event=%+v", second)
	}
	if s.PinView(ctx.Peer, "original").Pinned {
		t.Fatal("unpin remains visible")
	}
	if err = s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	reopened, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(reopened)
	if pending := reopened.PendingSharedPins(); len(pending) != 1 || pending[0] != second[0] {
		t.Fatalf("restart lost pending pin state: %+v", pending)
	}
	if err = reopened.CheckSharedPin(second[0]); err != nil {
		t.Fatal(err)
	}
}

func TestSharedPinReceiveRejectsUnauthorizedAndOrdersReplays(t *testing.T) {
	s, ctx, original := sharedFixture(t, true)
	target, _, err := s.PinEvidence(ctx.Peer, "original")
	if err != nil {
		t.Fatal(err)
	}
	makeRequest := func(counter uint64, operation string, active bool, actor string) domain.PinRequest {
		return domain.PinRequest{Kind: "shared-pin", Version: 1, Operation: operation, Original: original, MessageID: "original", Scope: "direct", Conversation: target.Conversation, Actor: actor, Recipient: ctx.Owner, Pairing: ctx.Pairing, GroupRevision: "0", Counter: fmt.Sprint(counter), Active: active}
	}
	if result, e := s.ReceiveSharedPin(ctx, makeRequest(1, strings.Repeat("1", 32), true, strings.Repeat("f", 71))); e == nil || result != "rejected" {
		t.Fatalf("unauthorized actor result=%q err=%v", result, e)
	}
	latest := makeRequest(3, strings.Repeat("3", 32), true, ctx.Remote)
	for _, row := range []struct {
		request domain.PinRequest
		want    string
	}{{latest, "applied"}, {makeRequest(2, strings.Repeat("2", 32), false, ctx.Remote), "superseded"}, {latest, "already-applied"}, {makeRequest(3, strings.Repeat("4", 32), false, ctx.Remote), "conflict"}} {
		got, e := s.ReceiveSharedPin(ctx, row.request)
		if got != row.want || e != nil {
			t.Fatalf("want %s got %q err %v", row.want, got, e)
		}
	}
	if view := s.PinView(ctx.Peer, "original"); !view.Pinned || view.Count != 1 {
		t.Fatalf("replay changed pin state: %+v", view)
	}
}

func TestGroupPinIsOwnerOnlyAndBoundToCurrentMembership(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	defer stopClearStore(s)
	group := signedDeleteGroup(t, ctx.Owner, ctx.Remote)
	ownerCtx := ctx
	ownerCtx.Owner = group.OwnerDeviceID
	s.ProfileMu.Lock()
	s.Profile.DeviceID = group.OwnerDeviceID
	s.ProfileMu.Unlock()
	peer := "group:" + group.ID
	s.Mu.Lock()
	if s.Groups == nil {
		s.Groups = map[string]domain.GroupRecord{}
	}
	s.Groups[group.ID] = domain.GroupRecord{Group: group, SelfID: ctx.Owner, Messages: []domain.GroupMessage{}, Outbox: map[string]*domain.MessagePayload{}}
	s.Mu.Unlock()
	original := &domain.EditOriginal{Scope: "group", ID: "pin-group", Nonce: strings.Repeat("a", 32), Author: ctx.Owner, Group: &group, GroupEvidence: domain.GroupEvidenceKey(group), Body: "keep", Timestamp: 7}
	message := domain.GroupMessage{ID: original.ID, GroupID: group.ID, SenderID: ctx.Owner, SenderName: "Owner", Body: "keep", Timestamp: 7, Outgoing: true, Status: "DELIVERED", EditOrigin: &domain.EditOrigin{Version: 1, Nonce: original.Nonce}, EditProvenance: original}
	if !s.InsertGroupMessage(group.ID, message, nil) {
		t.Fatal("failed to seed isolated group fixture")
	}
	target, _, err := s.PinEvidence(peer, message.ID)
	if err != nil {
		t.Fatal(err)
	}
	ctxs := map[string]domain.ClearContext{ctx.Remote: ownerCtx}
	if err = s.QueueSharedPin(group.OwnerDeviceID, target, domain.PinSave{PeerID: peer, MessageID: message.ID, Active: true}, ctxs, group.Revision); err != nil {
		t.Fatal(err)
	}
	request := s.PendingSharedPins()[0]
	if request.Scope != "group" || request.GroupRevision != "1" || request.Recipient != ctx.Remote {
		t.Fatalf("pin scope escaped group: %+v", request)
	}
	if err = s.CheckSharedPin(request); err != nil {
		t.Fatalf("current owner pin was not valid: %v", err)
	}
	other := ctx
	other.Owner, other.Remote = ctx.Remote, ctx.Owner
	if err = s.QueueSharedPin(ctx.Remote, target, domain.PinSave{PeerID: peer, MessageID: message.ID, Active: true}, map[string]domain.ClearContext{ctx.Owner: other}, group.Revision); err == nil || !strings.Contains(err.Error(), "signed group owner") {
		t.Fatalf("non-owner could pin: %v", err)
	}
	s.Mu.Lock()
	current := s.Groups[group.ID]
	current.Group.Revision++
	s.Groups[group.ID] = current
	s.Mu.Unlock()
	if err = s.CheckSharedPin(request); err == nil {
		t.Fatal("stale membership revision remained deliverable")
	}
}

func TestSharedPinSchemaMigrationPreservesExactBackupAndRejectsConflict(t *testing.T) {
	for _, conflict := range []bool{false, true} {
		t.Run(fmt.Sprint("conflict-", conflict), func(t *testing.T) {
			s, _, _ := sharedFixture(t, false)
			path := s.DataFile
			stopClearStore(s)
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			var snapshot map[string]any
			if err = json.Unmarshal(raw, &snapshot); err != nil {
				t.Fatal(err)
			}
			snapshot["schemaVersion"] = float64(7)
			delete(snapshot, "sharedPins")
			source, err := json.Marshal(snapshot)
			if err != nil {
				t.Fatal(err)
			}
			if err = os.WriteFile(path, source, 0600); err != nil {
				t.Fatal(err)
			}
			backup := path + ".before-shared-pins-v8.bak"
			if conflict {
				if err = os.WriteFile(backup, []byte("conflicting"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			loaded, loadErr := New(filepath.Dir(path), Options{Debounce: time.Hour})
			if conflict {
				if loadErr == nil || loaded != nil {
					if loaded != nil {
						stopClearStore(loaded)
					}
					t.Fatal("accepted conflicting backup")
				}
				after, _ := os.ReadFile(path)
				if string(after) != string(source) {
					t.Fatal("migration failure modified source bytes")
				}
				return
			}
			if loadErr != nil {
				t.Fatal(loadErr)
			}
			defer stopClearStore(loaded)
			after, _ := os.ReadFile(path)
			var upgraded historySnapshot
			if json.Unmarshal(after, &upgraded) != nil || upgraded.SchemaVersion != historySchemaVersion || validatePinState(&upgraded) != nil {
				t.Fatal("v8 pin migration did not validate")
			}
			saved, _ := os.ReadFile(backup)
			if string(saved) != string(source) {
				t.Fatal("backup is not byte exact")
			}
		})
	}
}
