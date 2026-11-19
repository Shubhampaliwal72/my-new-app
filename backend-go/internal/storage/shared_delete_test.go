package storage

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func deleteAuthorFixture(t *testing.T) (*Store, domain.ClearContext, string) {
	t.Helper()
	s, c, key := sharedFixture(t, false)
	return s, c, key
}

func signedDeleteGroup(t *testing.T, owner, recipient string) domain.Group {
	t.Helper()
	public, private, err := ed25519.GenerateKey(nil)
	if err != nil {
		t.Fatal(err)
	}
	hash := sha256.Sum256(append([]byte("lymora-device-v1\x00"), public...))
	group := domain.Group{ID: strings.Repeat("1", 32), Name: "Local team", OwnerID: owner, OwnerDeviceID: "device-v1-" + hex.EncodeToString(hash[:]), OwnerPublicKey: base64.StdEncoding.EncodeToString(public), CreatedAt: 100, Revision: 1, SecurityVersion: 1, Members: []domain.GroupMember{{ID: owner, DeviceID: owner, DisplayName: "Owner", JoinedRevision: 1}, {ID: recipient, DeviceID: recipient, DisplayName: "Recipient", JoinedRevision: 1}}}
	group.Signature = base64.StdEncoding.EncodeToString(ed25519.Sign(private, domain.GroupSigningBytes(group)))
	return group
}

func TestSharedDeleteAuthorRestartAndReceiverReplay(t *testing.T) {
	author, ac, key := deleteAuthorFixture(t)
	req := domain.DeleteSave{PeerID: ac.Peer, MessageID: "original", Original: key}
	contexts := map[string]domain.ClearContext{ac.Remote: ac}
	review, err := author.ReviewSharedDelete(domain.ClearContext{Owner: ac.Owner, Peer: ac.Peer}, req, contexts)
	if err != nil || review.Intended != 1 || review.Token == "" {
		t.Fatalf("review: %+v %v", review, err)
	}
	req.ExpectedReview = review.Token
	if err = author.QueueSharedDelete(domain.ClearContext{Owner: ac.Owner, Peer: ac.Peer}, req, contexts); err != nil {
		t.Fatal(err)
	}
	rows := author.LocalMessageHistory(ac.Peer)
	if len(rows) != 1 || rows[0].Body != "" || rows[0].SharedDelete == nil || !rows[0].SharedDelete.Terminal || rows[0].Status != "DELIVERED" {
		t.Fatalf("author terminal row: %+v", rows)
	}
	pending := author.PendingSharedDeletes()
	if len(pending) != 1 || pending[0].Original != key || pending[0].Recipient != ac.Remote {
		t.Fatalf("durable send intent: %+v", pending)
	}
	if err = author.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	dir := filepath.Dir(author.DataFile)
	stopClearStore(author)
	author2, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(author2)
	if got := author2.PendingSharedDeletes(); len(got) != 1 || got[0] != pending[0] {
		t.Fatalf("restart lost exact pending request: %+v", got)
	}

	// Receiver profile is isolated and reverses the authenticated device roles.
	receiver, rc := clearFixture(t, t.TempDir())
	rc.Owner, rc.Remote = ac.Remote, ac.Owner
	receiver.Clear.Owner = rc.Owner
	o := &domain.EditOriginal{Scope: "direct", ID: "original", Nonce: strings.Repeat("d", 32), Author: ac.Owner, Recipient: ac.Remote, Body: "original body", Timestamp: 123, Reply: "quoted"}
	m := &domain.MessagePayload{ID: o.ID, Type: "text", Body: o.Body, Timestamp: o.Timestamp, ReplyToMessageID: o.Reply, EditOrigin: &domain.EditOrigin{Version: 1, Nonce: o.Nonce}, EditProvenance: o, DeviceID: ac.Owner, TargetDeviceID: ac.Remote, PairingID: ac.Pairing, Outgoing: false, Status: "DELIVERED"}
	if !receiver.InsertMemory(rc.Peer, m) {
		t.Fatal("receiver original not stored")
	}
	got, err := receiver.ReceiveSharedDelete(rc, pending[0])
	if err != nil || got.Result != "applied" {
		t.Fatalf("receiver apply: %+v %v", got, err)
	}
	newer := &domain.MessagePayload{ID: "later", Type: "text", Body: "newer message", Timestamp: 456, Outgoing: true, Status: "DELIVERED"}
	if !receiver.InsertMemory(rc.Peer, newer) {
		t.Fatal("newer message fixture not stored")
	}
	if err = receiver.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	receiverDir := filepath.Dir(receiver.DataFile)
	stopClearStore(receiver)
	receiver2, err := New(receiverDir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(receiver2)
	got, err = receiver2.ReceiveSharedDelete(rc, pending[0])
	if err != nil || got.Result != "already-applied" {
		t.Fatalf("duplicate after restart: %+v %v", got, err)
	}
	if rows := receiver2.GetMessages(rc.Peer); len(rows) != 2 || rows[1].Body != "newer message" {
		t.Fatalf("duplicate delete changed other history: %+v", rows)
	}
	delayed := domain.EditRequest{Kind: "author-edit", Version: 1, Operation: fmt.Sprintf("%032x", 1), Sender: ac.Owner, Recipient: ac.Remote, Pairing: ac.Pairing, Original: key, Revision: "1", Body: "late edit", Hash: domain.EditHash(key, "1", "late edit")}
	reply, err := receiver2.ReceiveSharedEdit(rc, delayed)
	if err != nil || reply.Result != "unavailable" {
		t.Fatalf("late edit resurrected withdrawn original: %+v %v", reply, err)
	}
	wrong := pending[0]
	wrong.Operation = strings.Repeat("f", 32)
	deleteReply, err := receiver2.ReceiveSharedDelete(rc, wrong)
	if err != nil || deleteReply.Result == "applied" || deleteReply.Result == "already-applied" {
		t.Fatalf("conflicting operation accepted: %+v %v", deleteReply, err)
	}
}

func TestSharedDeleteMigrationPreservesExactSchemaFiveBytes(t *testing.T) {
	s, _ := clearFixture(t, t.TempDir())
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	path := s.DataFile
	dir := filepath.Dir(path)
	stopClearStore(s)
	raw, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	var value map[string]json.RawMessage
	if err = json.Unmarshal(raw, &value); err != nil {
		t.Fatal(err)
	}
	value["schemaVersion"] = json.RawMessage("5")
	delete(value, "sharedDeletes")
	raw, err = json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	loaded, err := New(dir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	defer stopClearStore(loaded)
	backup, err := os.ReadFile(path + ".before-shared-deletes-v6.bak")
	if err != nil || !bytes.Equal(backup, raw) {
		t.Fatalf("migration backup differs from exact source bytes: %v", err)
	}
	var migrated historySnapshot
	migratedBytes, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(migratedBytes, &migrated) != nil || migrated.SchemaVersion != historySchemaVersion || migrated.SharedDeletes == nil || migrated.SharedDeletes.Version != 1 || migrated.SharedReactions == nil {
		t.Fatalf("schema migration invalid: %v", err)
	}
	reactionBackup, err := os.ReadFile(path + ".before-shared-reactions-v7.bak")
	if err != nil || !bytes.Equal(reactionBackup, raw) {
		t.Fatalf("reaction migration backup differs from exact source bytes: %v", err)
	}
}

func TestSharedDeleteMalformedSchemaSixLedgerPreservesHistoryAndNoWriter(t *testing.T) {
	s, _ := clearFixture(t, t.TempDir())
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	path, dir := s.DataFile, filepath.Dir(s.DataFile)
	stopClearStore(s)
	var value map[string]json.RawMessage
	raw, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(raw, &value) != nil {
		t.Fatalf("fixture: %v", err)
	}
	value["sharedDeletes"] = json.RawMessage(`{"version":2,"records":{}}`)
	corrupt, err := json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, corrupt, 0600); err != nil {
		t.Fatal(err)
	}
	for range 2 {
		if opened, openErr := New(dir, Options{Debounce: time.Hour}); openErr == nil {
			stopClearStore(opened)
			t.Fatal("invalid schema-six ledger started persistence")
		}
		current, readErr := os.ReadFile(path)
		if readErr != nil || !bytes.Equal(current, corrupt) {
			t.Fatalf("invalid ledger changed original bytes: %v", readErr)
		}
	}
}

func TestSharedDeleteMigrationBackupConflictPreservesSourceAndBlocksWriter(t *testing.T) {
	s, _ := clearFixture(t, t.TempDir())
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	path, dir := s.DataFile, filepath.Dir(s.DataFile)
	stopClearStore(s)
	var value map[string]json.RawMessage
	raw, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(raw, &value) != nil {
		t.Fatalf("fixture: %v", err)
	}
	value["schemaVersion"] = json.RawMessage("5")
	delete(value, "sharedDeletes")
	raw, err = json.Marshal(value)
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path, raw, 0600); err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(path+".before-shared-deletes-v6.bak", []byte("conflicting recovery copy"), 0600); err != nil {
		t.Fatal(err)
	}
	if opened, openErr := New(dir, Options{Debounce: time.Hour}); openErr == nil {
		stopClearStore(opened)
		t.Fatal("migration with a conflicting backup started a writer")
	}
	current, err := os.ReadFile(path)
	if err != nil || !bytes.Equal(current, raw) {
		t.Fatalf("failed migration changed original bytes: %v", err)
	}
}

func TestSharedDeleteNewAttachmentHasOccurrenceBoundPreview(t *testing.T) {
	s, c := clearFixture(t, t.TempDir())
	file := &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "review-notes.pdf", Size: 1234, Type: "application/pdf", SHA256: strings.Repeat("b", 64)}
	o := domain.EditOriginal{Scope: "direct", ID: "file-message", Nonce: strings.Repeat("e", 32), Author: c.Owner, Recipient: c.Remote, Timestamp: 1234}
	p := &domain.DeleteOriginal{Original: o, Attachment: *file}
	m := &domain.MessagePayload{ID: o.ID, Type: "FILE", Body: "", Timestamp: o.Timestamp, FileAttachment: file, DeleteOrigin: &domain.EditOrigin{Version: 1, Nonce: o.Nonce}, DeleteProvenance: p, DeviceID: c.Owner, TargetDeviceID: c.Remote, PairingID: c.Pairing, Outgoing: true, Status: "DELIVERED"}
	if !s.InsertMemory(c.Peer, m) {
		t.Fatal("attachment original not stored")
	}
	key := domain.DeleteFingerprint(*p)
	evidence, err := s.DeleteEvidence(c.Peer, m.ID, key)
	if err != nil || evidence.Preview != file.Name || !evidence.Eligible {
		t.Fatalf("attachment deletion evidence: %+v %v", evidence, err)
	}
	review, err := s.ReviewSharedDelete(domain.ClearContext{Owner: c.Owner, Peer: c.Peer}, domain.DeleteSave{PeerID: c.Peer, MessageID: m.ID, Original: key}, map[string]domain.ClearContext{c.Remote: c})
	if err != nil || review.Preview != file.Name {
		t.Fatalf("attachment review omitted filename: %+v %v", review, err)
	}
}

func TestSharedDeleteGroupUsesSignedOriginalAudience(t *testing.T) {
	s, c := clearFixture(t, t.TempDir())
	group := signedDeleteGroup(t, c.Owner, c.Remote)
	peer := "group:" + group.ID
	original := &domain.EditOriginal{Scope: "group", ID: "group-original", Nonce: strings.Repeat("f", 32), Author: c.Owner, Group: &group, GroupEvidence: domain.GroupEvidenceKey(group), Body: "group words", Timestamp: 200}
	s.Mu.Lock()
	s.Groups = map[string]domain.GroupRecord{}
	s.Groups[group.ID] = domain.GroupRecord{Group: group, SelfID: c.Owner, Messages: []domain.GroupMessage{}, Outbox: map[string]*domain.MessagePayload{}}
	s.Mu.Unlock()
	message := domain.GroupMessage{ID: original.ID, GroupID: group.ID, SenderID: c.Owner, SenderName: "Owner", Body: original.Body, Timestamp: original.Timestamp, Outgoing: true, Status: "DELIVERED", Deliveries: map[string]string{c.Remote: "DELIVERED"}, EditOrigin: &domain.EditOrigin{Version: 1, Nonce: original.Nonce}, EditProvenance: original}
	if !s.InsertGroupMessage(group.ID, message, nil) {
		t.Fatal("group original not inserted")
	}
	key := domain.EditFingerprint(*original)
	request := domain.DeleteSave{PeerID: peer, MessageID: original.ID, Original: key}
	targets := map[string]domain.ClearContext{c.Remote: c}
	ctx := domain.ClearContext{Owner: c.Owner, Peer: peer}
	review, err := s.ReviewSharedDelete(ctx, request, targets)
	if err != nil || review.Intended != 1 {
		t.Fatalf("signed group review failed: %+v %v", review, err)
	}
	request.ExpectedReview = review.Token
	if err = s.QueueSharedDelete(ctx, request, targets); err != nil {
		t.Fatal(err)
	}
	record, ok := s.GetGroupRecord(group.ID)
	if !ok || len(record.Messages) != 1 || record.Messages[0].Body != "" || record.Messages[0].WithdrawalKey != key {
		t.Fatalf("group message was not terminally withdrawn: %+v", record)
	}
	if err = s.CheckSharedDelete(s.PendingSharedDeletes()[0]); err != nil {
		t.Fatalf("signed fixed-audience request failed scope check: %v", err)
	}
}

func TestSharedDeleteWriteFailureKeepsOriginalAndDoesNotQueue(t *testing.T) {
	s, c, key := deleteAuthorFixture(t)
	req := domain.DeleteSave{PeerID: c.Peer, MessageID: "original", Original: key}
	targets := map[string]domain.ClearContext{c.Remote: c}
	ctx := domain.ClearContext{Owner: c.Owner, Peer: c.Peer}
	review, err := s.ReviewSharedDelete(ctx, req, targets)
	if err != nil {
		t.Fatal(err)
	}
	req.ExpectedReview = review.Token
	s.Options.HistoryIOFault = func(stage string) error {
		if stage == "write" {
			return fmt.Errorf("simulated disk failure")
		}
		return nil
	}
	if err = s.QueueSharedDelete(ctx, req, targets); err == nil {
		t.Fatal("failed disk write acknowledged deletion")
	}
	if rows := s.LocalMessageHistory(c.Peer); len(rows) != 1 || rows[0].Body != "original body" || rows[0].SharedDelete == nil || rows[0].SharedDelete.Terminal || len(s.PendingSharedDeletes()) != 0 {
		t.Fatalf("failed write changed live history: %+v", rows)
	}
}
