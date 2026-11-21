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

func TestSharedReactionTogglePersistsAndDoesNotDuplicate(t *testing.T) {
	s, ctx, original := sharedFixture(t, false)
	s.ProfileMu.Lock()
	s.Profile.DeviceID = ctx.Owner
	s.ProfileMu.Unlock()
	target, _, err := s.ReactionEvidence(ctx.Peer, "original")
	if err != nil {
		t.Fatal(err)
	}
	save := domain.ReactionSave{PeerID: ctx.Peer, MessageID: "original", Emoji: "👍", Active: true}
	contexts := map[string]domain.ClearContext{ctx.Remote: ctx}
	if err = s.QueueSharedReaction(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	if got := s.ReactionViews(ctx.Peer, "original"); len(got) != 1 || got[0].Count != 1 || !got[0].ReactedByMe {
		t.Fatalf("first reaction view: %+v", got)
	}
	first := s.PendingSharedReactions()
	if len(first) != 1 || first[0].Original != original || first[0].Counter != "1" {
		t.Fatalf("first event: %+v", first)
	}
	if err = s.QueueSharedReaction(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	if got := s.PendingSharedReactions(); len(got) != 1 {
		t.Fatalf("duplicate toggle added an event: %+v", got)
	}
	if changed, markErr := s.MarkSharedReaction(first[0], "applied"); markErr != nil || !changed {
		t.Fatalf("confirmation: %v %v", changed, markErr)
	}
	save.Active = false
	if err = s.QueueSharedReaction(ctx.Owner, target, save, contexts, 0); err != nil {
		t.Fatal(err)
	}
	second := s.PendingSharedReactions()
	if len(second) != 1 || second[0].Counter != "2" || second[0].Active {
		t.Fatalf("removal event: %+v", second)
	}
	if got := s.ReactionViews(ctx.Peer, "original"); len(got) != 0 {
		t.Fatalf("removed reaction remains visible: %+v", got)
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
	if got := reopened.PendingSharedReactions(); len(got) != 1 || got[0] != second[0] {
		t.Fatalf("restart lost pending reaction: %+v", got)
	}
	if err = reopened.CheckSharedReaction(second[0]); err != nil {
		t.Fatalf("restart target validation: %v", err)
	}
}

func TestSharedReactionReceiveDeduplicatesAndOrdersEvents(t *testing.T) {
	s, ctx, original := sharedFixture(t, true)
	target, _, err := s.ReactionEvidence(ctx.Peer, "original")
	if err != nil {
		t.Fatal(err)
	}
	request := func(counter uint64, op string, active bool) domain.ReactionRequest {
		return domain.ReactionRequest{Kind: "message-reaction", Version: 1, Operation: op, Original: original, MessageID: "original", Scope: "direct", Conversation: target.Conversation, Actor: ctx.Remote, Recipient: ctx.Owner, Pairing: ctx.Pairing, GroupRevision: "0", Counter: fmt.Sprint(counter), Emoji: "❤️", Active: active}
	}
	latest := request(3, strings.Repeat("3", 32), true)
	for _, row := range []struct {
		r    domain.ReactionRequest
		want string
	}{{latest, "applied"}, {request(2, strings.Repeat("2", 32), false), "superseded"}, {latest, "already-applied"}, {request(3, strings.Repeat("4", 32), false), "conflict"}} {
		got, e := s.ReceiveSharedReaction(ctx, row.r)
		if got != row.want || e != nil {
			t.Fatalf("%s got %q err %v", row.want, got, e)
		}
	}
	if got := s.ReactionViews(ctx.Peer, "original"); len(got) != 1 || got[0].Count != 1 {
		t.Fatalf("replay altered state: %+v", got)
	}
}

func TestGroupReactionUsesSignedOriginalMembershipAndRevision(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	defer stopClearStore(s)
	group := signedDeleteGroup(t, ctx.Owner, ctx.Remote)
	peer := "group:" + group.ID
	s.Mu.Lock()
	if s.Groups == nil {
		s.Groups = make(map[string]domain.GroupRecord)
	}
	s.Groups[group.ID] = domain.GroupRecord{Group: group, SelfID: ctx.Owner, Messages: []domain.GroupMessage{}, Outbox: map[string]*domain.MessagePayload{}}
	s.Mu.Unlock()
	original := &domain.EditOriginal{Scope: "group", ID: "group-reaction", Nonce: strings.Repeat("a", 32), Author: ctx.Owner, Group: &group, GroupEvidence: domain.GroupEvidenceKey(group), Body: "hello group", Timestamp: 321}
	message := domain.GroupMessage{ID: original.ID, GroupID: group.ID, SenderID: ctx.Owner, SenderName: "Owner", Body: original.Body, Timestamp: original.Timestamp, Outgoing: true, Status: "DELIVERED", Deliveries: map[string]string{ctx.Remote: "DELIVERED"}, EditOrigin: &domain.EditOrigin{Version: 1, Nonce: original.Nonce}, EditProvenance: original}
	if !s.InsertGroupMessage(group.ID, message, nil) {
		t.Fatal("group original not stored")
	}
	target, _, err := s.ReactionEvidence(peer, message.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err = s.QueueSharedReaction(ctx.Owner, target, domain.ReactionSave{PeerID: peer, MessageID: message.ID, Emoji: "🎉", Active: true}, map[string]domain.ClearContext{ctx.Remote: ctx}, group.Revision); err != nil {
		t.Fatal(err)
	}
	pending := s.PendingSharedReactions()
	if len(pending) != 1 || pending[0].Scope != "group" || pending[0].Conversation != group.ID || pending[0].GroupRevision != "1" || pending[0].Recipient != ctx.Remote {
		t.Fatalf("group event escaped its signed audience/revision: %+v", pending)
	}
	if err = s.CheckSharedReaction(pending[0]); err != nil {
		t.Fatalf("signed group target failed after queue: %v", err)
	}
	if err = s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	rows, err := s.LocalGroupHistory(group.ID)
	if err != nil || len(rows) != 1 || len(rows[0].Reactions) != 1 || rows[0].Reactions[0].Count != 1 {
		t.Fatalf("group reaction view: %+v %v", rows, err)
	}
}

func TestSharedReactionMigrationBackupAndFailurePreserveOriginal(t *testing.T) {
	for _, failBackup := range []bool{false, true} {
		t.Run(fmt.Sprint("backup-failure-", failBackup), func(t *testing.T) {
			s, _, _ := sharedFixture(t, false)
			path := s.DataFile
			stopClearStore(s)
			var snapshot map[string]any
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			if err = json.Unmarshal(raw, &snapshot); err != nil {
				t.Fatal(err)
			}
			snapshot["schemaVersion"] = float64(6)
			original, err := json.Marshal(snapshot)
			if err != nil {
				t.Fatal(err)
			}
			if err = os.WriteFile(path, original, 0600); err != nil {
				t.Fatal(err)
			}
			backup := path + ".before-shared-reactions-v7.bak"
			if failBackup {
				if err = os.WriteFile(backup, []byte("different bytes"), 0600); err != nil {
					t.Fatal(err)
				}
			}
			loaded, loadErr := New(filepath.Dir(path), Options{Debounce: time.Hour})
			if failBackup {
				if loadErr == nil || loaded != nil {
					if loaded != nil {
						stopClearStore(loaded)
					}
					t.Fatal("conflicting backup was accepted")
				}
				after, _ := os.ReadFile(path)
				if string(after) != string(original) {
					t.Fatal("failed backup changed source history")
				}
				return
			}
			if loadErr != nil {
				t.Fatal(loadErr)
			}
			defer stopClearStore(loaded)
			var upgraded historySnapshot
			written, _ := os.ReadFile(path)
			if json.Unmarshal(written, &upgraded) != nil || upgraded.SchemaVersion != historySchemaVersion || validateReactionState(&upgraded) != nil || validatePinState(&upgraded) != nil {
				t.Fatal("reaction schema migration did not commit")
			}
			bytes, _ := os.ReadFile(backup)
			if string(bytes) != string(original) {
				t.Fatal("migration backup was not exact")
			}
		})
	}
}

func TestSchemaSevenMissingReactionLedgerFailsClosedWithoutReplacingHistory(t *testing.T) {
	s, _, _ := sharedFixture(t, false)
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	path := s.DataFile
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	stopClearStore(s)
	var snapshot map[string]any
	original, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(original, &snapshot) != nil {
		t.Fatal(err)
	}
	delete(snapshot, "sharedReactions")
	malformed, err := json.Marshal(snapshot)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, malformed, 0600); err != nil {
		t.Fatal(err)
	}
	if loaded, loadErr := New(filepath.Dir(path), Options{}); loadErr == nil || loaded != nil {
		if loaded != nil {
			stopClearStore(loaded)
		}
		t.Fatal("schema 7 history without its reaction ledger was accepted")
	}
	after, err := os.ReadFile(path)
	if err != nil || string(after) != string(malformed) {
		t.Fatal("failed schema validation replaced existing history")
	}
}
