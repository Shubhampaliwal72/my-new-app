package storage

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const backupTestPassword = "correct-horse-battery-92"

func TestBackupPBKDF2SHA256KnownVector(t *testing.T) {
	got := hex.EncodeToString(pbkdf2SHA256([]byte("password"), []byte("salt"), 1, 32))
	if got != "120fb6cffcf8b32c43e7225256c4f837a86548c92ccc35480805987cb70be17b" {
		t.Fatalf("PBKDF2 vector mismatch: %s", got)
	}
}

func userBackupStore(t *testing.T) *Store {
	t.Helper()
	s, err := New(t.TempDir(), Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "test", 1 << 40, nil }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopClearStore(s) })
	return s
}
func saveBackupFixture(t *testing.T, s *Store) {
	t.Helper()
	peer := "192.0.2.8:8890"
	if !s.InsertMemory(peer, &domain.MessagePayload{ID: "text-1", Type: "text", From: "Alice", To: "me", Body: "saved note", Timestamp: 10, Status: "DELIVERED"}) {
		t.Fatal("insert message")
	}
	data := []byte("attachment data")
	sum := sha256.Sum256(data)
	id := strings.Repeat("a", 32)
	meta, err := s.SaveAttachment(domain.FileAttachment{ID: id, Name: "note.txt", Type: "text/plain", Size: int64(len(data)), SHA256: hex.EncodeToString(sum[:])}, bytes.NewReader(data))
	if err != nil {
		t.Fatal(err)
	}
	if !s.InsertMemory(peer, &domain.MessagePayload{ID: "file-1", Type: "FILE", From: "Alice", To: "me", Body: "", Timestamp: 11, Status: "DELIVERED", FileAttachment: &meta}) {
		t.Fatal("insert file message")
	}
	gid := strings.Repeat("b", 32)
	if s.Groups == nil {
		s.Groups = map[string]domain.GroupRecord{}
	}
	s.Groups[gid] = domain.GroupRecord{Group: domain.Group{ID: gid, Name: "Project room", CreatedAt: 5, Revision: 3, OwnerPublicKey: "must not export", Signature: "must not export", Members: []domain.GroupMember{{ID: "trusted-device", DisplayName: "Trusted"}}}, SelfID: "self", Messages: []domain.GroupMessage{{ID: "g-1", GroupID: gid, SenderName: "Bob", Body: "group note", Timestamp: 12, Status: "DELIVERED", Deliveries: map[string]string{"device": "READ"}}}, Outbox: map[string]*domain.MessagePayload{"secret": {ID: "secret", Body: "never export"}}}
	s.NotifySave()
	if err = s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
}

func TestUserBackupEncryptedRoundTripDeduplicatesAndPreservesSecurity(t *testing.T) {
	source := userBackupStore(t)
	saveBackupFixture(t, source)
	archive, err := source.ExportUserBackup(backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Contains(archive, []byte("saved note")) || bytes.Contains(archive, []byte("must not export")) {
		t.Fatal("archive exposed plaintext or excluded state")
	}
	dest := userBackupStore(t)
	dest.State.InstanceID = "keep-current-instance"
	dest.Profile.DisplayName = "Current profile"
	peer := "192.0.2.8:8890"
	dest.Peers["192.0.2.8:8890"] = &domain.Peer{ID: peer, DisplayName: "Current peer", DeviceID: "current-device"}
	trustPath := filepath.Join(filepath.Dir(dest.DataFile), "trust-v1.json")
	trustBytes := []byte(`{"version":2,"decisions":["current"]}`)
	if err = os.WriteFile(trustPath, trustBytes, 0600); err != nil {
		t.Fatal(err)
	}
	keyPath := filepath.Join(filepath.Dir(filepath.Dir(dest.DataFile)), "security", "device-key.fixture")
	if err = os.MkdirAll(filepath.Dir(keyPath), 0700); err != nil {
		t.Fatal(err)
	}
	keyBytes := []byte("private-key-fixture-must-remain-local")
	if err = os.WriteFile(keyPath, keyBytes, 0600); err != nil {
		t.Fatal(err)
	}
	if !dest.InsertMemory(peer, &domain.MessagePayload{ID: "keep", Type: "text", Body: "current", Timestamp: 20}) {
		t.Fatal("insert current")
	}
	if err = dest.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	clearBefore := copyClearState(dest.Clear)
	instanceBefore := dest.InstanceID
	count, err := dest.RestoreUserBackup(archive, backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	if count.Messages != 3 || !count.Changed {
		t.Fatalf("restored %+v records", count)
	}
	if dest.InstanceID != instanceBefore {
		t.Fatal("restore changed instance identity")
	}
	if !bytes.Equal(trustBytes, mustRead(t, trustPath)) {
		t.Fatal("restore changed device trust")
	}
	if !bytes.Equal(keyBytes, mustRead(t, keyPath)) {
		t.Fatal("restore changed local private identity fixture")
	}
	if len(dest.Messages[peer]) != 3 {
		t.Fatalf("direct history count %d", len(dest.Messages[peer]))
	}
	if !clearAuthorityEqual(clearBefore, dest.Clear) {
		t.Fatal("restore changed authoritative clear-operation history")
	}
	if existing, file, err := dest.OpenAttachment(strings.Repeat("a", 32)); err != nil || existing.Name != "note.txt" {
		t.Fatalf("attachment restore: %+v %v", existing, err)
	} else {
		_ = file.Close()
	}
	group, ok := dest.Groups[strings.Repeat("b", 32)]
	if !ok || group.Group.Signature != "" || len(group.Group.Members) != 0 || len(group.Outbox) != 0 || domain.GroupState(group) != "removed" {
		t.Fatalf("imported group was not inert: %+v", group)
	}
	count, err = dest.RestoreUserBackup(archive, backupTestPassword)
	if err != nil || count.Changed || count.Messages != 0 {
		t.Fatalf("duplicate restore: result=%+v err=%v", count, err)
	}
	if dest.InstanceID != instanceBefore || !bytes.Equal(trustBytes, mustRead(t, trustPath)) || !bytes.Equal(keyBytes, mustRead(t, keyPath)) || !clearAuthorityEqual(clearBefore, dest.Clear) {
		t.Fatal("duplicate restore changed identity, trust, or security-operation state")
	}
}

func TestUserBackupRejectsPasswordCorruptionAndIncompatible(t *testing.T) {
	s := userBackupStore(t)
	saveBackupFixture(t, s)
	securityPaths, securityValues := writeBackupSecurityFixture(t, s)
	archive, err := s.ExportUserBackup(backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	before := mustRead(t, s.DataFile)
	instance := s.InstanceID
	clear := copyClearState(s.Clear)
	if _, err = s.RestoreUserBackup(archive, "wrong-password-123"); err == nil {
		t.Fatal("wrong password accepted")
	}
	assertBackupStateUnchanged(t, s, before, instance, clear)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	corrupt := append([]byte(nil), archive...)
	corrupt[len(corrupt)-1] ^= 0x80
	if _, err = s.RestoreUserBackup(corrupt, backupTestPassword); err == nil {
		t.Fatal("corrupt archive accepted")
	}
	assertBackupStateUnchanged(t, s, before, instance, clear)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	short := append([]byte(nil), []byte("LYMORA-BACKUP\x02")...)
	if _, err = s.RestoreUserBackup(short, backupTestPassword); err == nil {
		t.Fatal("incompatible format accepted")
	}
	assertBackupStateUnchanged(t, s, before, instance, clear)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	plain, err := decryptBackup(archive, backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := decodeBackupZip(plain)
	if err != nil {
		t.Fatal(err)
	}
	var old historySnapshot
	if err = json.Unmarshal(parsed.History, &old); err != nil {
		t.Fatal(err)
	}
	old.SchemaVersion = historySchemaVersion - 1
	parsed.History, err = json.Marshal(old)
	if err != nil {
		t.Fatal(err)
	}
	parsed.Manifest.HistorySHA256 = digestHex(parsed.History)
	zipBytes, err := encodeBackupZip(parsed.Manifest, parsed.History, parsed.Attachments)
	if err != nil {
		t.Fatal(err)
	}
	oldSchema, err := encryptBackup(zipBytes, backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.RestoreUserBackup(oldSchema, backupTestPassword); err == nil {
		t.Fatal("incompatible history schema accepted")
	}
	assertBackupStateUnchanged(t, s, before, instance, clear)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	if _, err = s.ExportUserBackup("too-short"); err == nil {
		t.Fatal("weak password accepted")
	}
}

func TestUserBackupConflictAndInterruptedCommitPreservePriorState(t *testing.T) {
	source := userBackupStore(t)
	saveBackupFixture(t, source)
	archive, err := source.ExportUserBackup(backupTestPassword)
	if err != nil {
		t.Fatal(err)
	}
	conflict := userBackupStore(t)
	securityPaths, securityValues := writeBackupSecurityFixture(t, conflict)
	peer := "192.0.2.8:8890"
	conflict.InsertMemory(peer, &domain.MessagePayload{ID: "text-1", Type: "text", Body: "different", Timestamp: 10})
	if err = conflict.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	before := mustRead(t, conflict.DataFile)
	instanceBefore := conflict.InstanceID
	clearBefore := copyClearState(conflict.Clear)
	if _, err = conflict.RestoreUserBackup(archive, backupTestPassword); err == nil {
		t.Fatal("conflicting message accepted")
	}
	if !bytes.Equal(before, mustRead(t, conflict.DataFile)) {
		t.Fatal("conflict changed history")
	}
	assertBackupStateUnchanged(t, conflict, before, instanceBefore, clearBefore)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	interrupted := userBackupStore(t)
	securityPaths, securityValues = writeBackupSecurityFixture(t, interrupted)
	interrupted.InsertMemory(peer, &domain.MessagePayload{ID: "keep", Type: "text", Body: "original", Timestamp: 1})
	if err = interrupted.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	original := mustRead(t, interrupted.DataFile)
	instanceBefore = interrupted.InstanceID
	clearBefore = copyClearState(interrupted.Clear)
	interrupted.Options.HistoryIOFault = func(stage string) error {
		if stage == "write" {
			return errors.New("simulated interrupted restore")
		}
		return nil
	}
	if _, err = interrupted.RestoreUserBackup(archive, backupTestPassword); err == nil {
		t.Fatal("injected commit failure ignored")
	}
	if !bytes.Equal(original, mustRead(t, interrupted.DataFile)) {
		t.Fatal("failed restore changed history")
	}
	assertBackupStateUnchanged(t, interrupted, original, instanceBefore, clearBefore)
	assertSecurityFixtureUnchanged(t, securityPaths, securityValues)
	backups, err := filepath.Glob(filepath.Join(filepath.Dir(interrupted.DataFile), "messengerdb.before-restore-*.bak"))
	if err != nil || len(backups) != 1 || !bytes.Equal(original, mustRead(t, backups[0])) {
		t.Fatalf("verified pre-restore copy missing or incorrect: %v %v", backups, err)
	}
	if _, err = os.Stat(filepath.Join(filepath.Dir(interrupted.DataFile), "attachments", strings.Repeat("a", 32))); !os.IsNotExist(err) {
		t.Fatal("failed restore left a published attachment")
	}
	recoveredDir := t.TempDir()
	if err = os.WriteFile(filepath.Join(recoveredDir, "messengerdb.json"), mustRead(t, backups[0]), 0600); err != nil {
		t.Fatal(err)
	}
	recovered, err := New(recoveredDir, Options{Debounce: time.Hour})
	if err != nil {
		t.Fatal("pre-restore backup could not recover history:", err)
	}
	defer stopClearStore(recovered)
	if len(recovered.Messages[peer]) != 1 || recovered.Messages[peer][0].ID != "keep" {
		t.Fatal("pre-restore recovery did not retain the original history")
	}
}

func mustRead(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}
func clearEqual(a, b *domain.ClearState) bool {
	x, _ := json.Marshal(a)
	y, _ := json.Marshal(b)
	return bytes.Equal(x, y)
}
func clearAuthorityEqual(a, b *domain.ClearState) bool {
	return a != nil && b != nil && a.Owner == b.Owner && a.Epoch == b.Epoch && a.Next <= b.Next && mapsEqualUint(a.Cleared, b.Cleared) && mapsEqualOperations(a.Operations, b.Operations)
}
func mapsEqualUint(a, b map[string]uint64) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		if b[k] != v {
			return false
		}
	}
	return true
}
func mapsEqualOperations(a, b map[string]domain.ClearOperation) bool {
	if len(a) != len(b) {
		return false
	}
	for k, v := range a {
		other, ok := b[k]
		if !ok {
			return false
		}
		x, _ := json.Marshal(v)
		y, _ := json.Marshal(other)
		if !bytes.Equal(x, y) {
			return false
		}
	}
	return true
}
func assertBackupStateUnchanged(t *testing.T, s *Store, history []byte, instance string, clear *domain.ClearState) {
	t.Helper()
	if !bytes.Equal(history, mustRead(t, s.DataFile)) {
		t.Fatal("rejected restore changed history")
	}
	if instance != s.InstanceID || !clearEqual(clear, s.Clear) {
		t.Fatal("rejected restore changed local identity or authoritative clear state")
	}
}
func writeBackupSecurityFixture(t *testing.T, s *Store) ([]string, [][]byte) {
	t.Helper()
	root := filepath.Dir(s.DataFile)
	keyPath := filepath.Join(filepath.Dir(root), "security", "device-key.fixture")
	trustPath := filepath.Join(root, "trust-v1.json")
	if err := os.MkdirAll(filepath.Dir(keyPath), 0700); err != nil {
		t.Fatal(err)
	}
	values := [][]byte{[]byte("private-key-fixture"), []byte(`{"trust":"fixture"}`)}
	for i, p := range []string{keyPath, trustPath} {
		if err := os.WriteFile(p, values[i], 0600); err != nil {
			t.Fatal(err)
		}
	}
	return []string{keyPath, trustPath}, values
}
func assertSecurityFixtureUnchanged(t *testing.T, paths []string, values [][]byte) {
	t.Helper()
	for i, p := range paths {
		if !bytes.Equal(values[i], mustRead(t, p)) {
			t.Fatalf("restore changed excluded identity/trust file %s", p)
		}
	}
}
