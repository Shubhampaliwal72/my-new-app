package storage

import (
	"bytes"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"
)

func sharedFixture(t *testing.T, receiver bool) (*Store, domain.ClearContext, string) {
	t.Helper()
	s, c := clearFixture(t, t.TempDir())
	author, recipient := c.Owner, c.Remote
	if receiver {
		author, recipient = c.Remote, c.Owner
	}
	o := &domain.EditOriginal{Scope: "direct", ID: "original", Nonce: strings.Repeat("d", 32), Author: author, Recipient: recipient, Body: "original body", Timestamp: 123, Reply: "quoted"}
	m := &domain.MessagePayload{ID: o.ID, EditOrigin: &domain.EditOrigin{Version: 1, Nonce: o.Nonce}, EditProvenance: o, DeviceID: author, TargetDeviceID: recipient, PairingID: c.Pairing, Body: o.Body, Timestamp: 123, Type: "text", Outgoing: !receiver, Status: "DELIVERED", ReplyToMessageID: o.Reply, To: c.Peer, TargetPeerID: c.Peer, SenderPeerID: c.Peer}
	if !s.InsertMemory(c.Peer, m) {
		t.Fatal("original not stored")
	}
	return s, c, domain.EditFingerprint(*o)
}
func sharedRequest(c domain.ClearContext, key string, n uint64, body string) domain.EditRequest {
	revision := strconv.FormatUint(n, 10)
	return domain.EditRequest{Kind: "author-edit", Version: 1, Operation: fmt.Sprintf("%032x", n), Sender: c.Remote, Recipient: c.Owner, Pairing: c.Pairing, Original: key, Revision: revision, Hash: domain.EditHash(key, revision, body), Body: body}
}
func queueShared(t *testing.T, s *Store, c domain.ClearContext, expected, body string) domain.EditRequest {
	t.Helper()
	if e := s.QueueSharedEdit(c, domain.SharedEditSave{PeerID: c.Peer, MessageID: "original", ExpectedRevision: expected, Body: body}, map[string]domain.ClearContext{c.Remote: c}); e != nil {
		t.Fatal(e)
	}
	return s.PendingSharedEdits()[0]
}
func TestSharedRevisionsReplayMissingAndRestart(t *testing.T) {
	s, c, key := sharedFixture(t, true)
	third := sharedRequest(c, key, 3, "third")
	for _, item := range []struct {
		r      domain.EditRequest
		result string
	}{{third, "applied"}, {sharedRequest(c, key, 2, "second"), "superseded"}, {third, "already-applied"}, {sharedRequest(c, key, 3, "forged equal"), "conflict"}} {
		reply, e := s.ReceiveSharedEdit(c, item.r)
		if e != nil || reply.Result != item.result {
			t.Fatalf("%s: %+v %v", item.result, reply, e)
		}
	}
	if rows := s.GetMessages(c.Peer); len(rows) != 1 || rows[0].Body != "original body" || rows[0].ReplyToMessageID != "quoted" || rows[0].Status != "DELIVERED" {
		t.Fatal("immutable original changed")
	}
	if view := s.LocalMessageHistory(c.Peer)[0]; view.DisplayBody() != "third" || view.SharedEdit.Revision != "3" {
		t.Fatalf("view %+v", view)
	}
	dir := filepath.Dir(s.DataFile)
	stopClearStore(s)
	reopen, e := New(dir, Options{Debounce: time.Hour})
	if e != nil {
		t.Fatal(e)
	}
	defer stopClearStore(reopen)
	reply, e := reopen.ReceiveSharedEdit(c, third)
	if e != nil || reply.Result != "already-applied" {
		t.Fatalf("restart %v %+v", e, reply)
	}
	bad := third
	bad.Original = strings.Repeat("f", 64)
	bad.Hash = domain.EditHash(bad.Original, bad.Revision, bad.Body)
	reply, e = reopen.ReceiveSharedEdit(c, bad)
	if e != nil || reply.Result != "unavailable" || len(reopen.GetMessages(c.Peer)) != 1 {
		t.Fatal("missing edit created original")
	}
	if !reopen.DeleteMessage(c.Peer, "original") {
		t.Fatal("delete")
	}
	if e = reopen.PersistenceWriter.FlushAtomic(); e != nil {
		t.Fatal(e)
	}
	reply, e = reopen.ReceiveSharedEdit(c, third)
	if e != nil || reply.Result != "unavailable" {
		t.Fatal("deleted original resurrected")
	}
}
func TestSharedAuthorCASCoalescingStaleACKAndPrivateOverride(t *testing.T) {
	s, c, key := sharedFixture(t, false)
	if _, e := s.EditLocalMessage(domain.LocalEditRequest{PeerID: c.Peer, MessageID: "original", Body: "private correction"}); e != nil {
		t.Fatal(e)
	}
	first := queueShared(t, s, c, "0", "first shared")
	if e := s.QueueSharedEdit(c, domain.SharedEditSave{PeerID: c.Peer, MessageID: "original", ExpectedRevision: "0", Body: "stale"}, map[string]domain.ClearContext{c.Remote: c}); e == nil {
		t.Fatal("stale CAS accepted")
	}
	second := queueShared(t, s, c, "1", "second shared")
	if len(s.PendingSharedEdits()) != 1 {
		t.Fatal("unbounded superseded queue")
	}
	if e := s.MarkSharedEdit(first, "applied"); e != nil {
		t.Fatal(e)
	}
	if r := s.SharedEdits.Records[key]; r.Targets[c.Remote].State != "pending" || r.Revision != "2" {
		t.Fatal("stale ACK confirmed latest")
	}
	if e := s.MarkSharedEdit(second, "already-applied"); e != nil {
		t.Fatal(e)
	}
	v := s.LocalMessageHistory(c.Peer)[0]
	if v.DisplayBody() != "private correction" || v.SharedEdit.Body != "second shared" || v.SharedEdit.State != "confirmed" || len(s.PendingSharedEdits()) != 0 {
		t.Fatalf("wrong private/shared precedence %+v", v)
	}
	// Decimal counters remain exact above JavaScript's safe integer range.
	s.Mu.Lock()
	r := s.SharedEdits.Records[key]
	r.Revision = "9007199254740993"
	r.Hash = domain.EditHash(key, r.Revision, r.Body)
	s.SharedEdits.Records[key] = r
	s.Mu.Unlock()
	next := queueShared(t, s, c, "9007199254740993", "large revision")
	if next.Revision != "9007199254740994" {
		t.Fatal("revision rounded")
	}
}
func TestSharedFaultsNeverAcknowledgeOrChangeLiveState(t *testing.T) {
	for _, point := range []string{"write", "short-write", "sync", "close", "rename", "after-rename"} {
		t.Run(point, func(t *testing.T) {
			s, c, key := sharedFixture(t, true)
			if e := s.PersistenceWriter.FlushAtomic(); e != nil {
				t.Fatal(e)
			}
			before := readClearBytes(t, s.DataFile)
			s.Options.HistoryIOFault = func(stage string) error {
				if stage == point {
					return fmt.Errorf("fixture")
				}
				return nil
			}
			reply, e := s.ReceiveSharedEdit(c, sharedRequest(c, key, 1, "new body"))
			if e == nil || reply.Result == "applied" || s.SharedEdits.Records[key].Revision != "0" {
				t.Fatal("failed save acknowledged or leaked")
			}
			after := readClearBytes(t, s.DataFile)
			if point != "after-rename" && !bytes.Equal(before, after) {
				t.Fatal("pre-commit bytes changed")
			}
			s.Options.HistoryIOFault = nil
			if point == "after-rename" {
				if s.PersistenceWriter.FlushAtomic() == nil {
					t.Fatal("uncertain writer admitted stale flush")
				}
				dir := filepath.Dir(s.DataFile)
				stopClearStore(s)
				s2, e := New(dir, Options{Debounce: time.Hour})
				if e != nil {
					t.Fatal(e)
				}
				defer stopClearStore(s2)
				if s2.SharedEdits.Records[key].Revision != "1" {
					t.Fatal("committed replacement lost")
				}
			}
		})
	}
}
func TestSharedSchemaMigrationBackupAndConflicts(t *testing.T) {
	for _, point := range []string{"", "write", "sync", "close", "rename"} {
		t.Run(point, func(t *testing.T) {
			s, _ := clearFixture(t, t.TempDir())
			path := s.DataFile
			stopClearStore(s)
			var d historySnapshot
			if json.Unmarshal(readClearBytes(t, path), &d) != nil {
				t.Fatal("fixture")
			}
			d.SchemaVersion = 4
			d.SharedEdits = nil
			original, _ := json.MarshalIndent(d, "", " ")
			_ = os.WriteFile(path, original, 0600)
			options := Options{Debounce: time.Hour}
			if point != "" {
				options.HistoryIOFault = func(stage string) error {
					if stage == point {
						return fmt.Errorf("fixture")
					}
					return nil
				}
			}
			loaded, e := New(filepath.Dir(path), options)
			backup := path + ".before-shared-edits-v5.bak"
			if !bytes.Equal(readClearBytes(t, backup), original) {
				t.Fatal("backup not exact")
			}
			if point != "" {
				if e == nil || loaded != nil || !bytes.Equal(readClearBytes(t, path), original) {
					t.Fatal("failed migration overwrote original or started writer")
				}
			} else {
				if e != nil {
					t.Fatal(e)
				}
				defer stopClearStore(loaded)
				if len(loaded.SharedEdits.Records) != 0 {
					t.Fatal("legacy eligibility invented")
				}
			}
		})
	}
	s, _ := clearFixture(t, t.TempDir())
	path := s.DataFile
	stopClearStore(s)
	raw := readClearBytes(t, path)
	var d historySnapshot
	_ = json.Unmarshal(raw, &d)
	d.SchemaVersion = 4
	d.SharedEdits = nil
	raw, _ = json.Marshal(d)
	_ = os.WriteFile(path, raw, 0600)
	_ = os.WriteFile(path+".before-shared-edits-v5.bak", []byte("different evidence"), 0600)
	if loaded, e := New(filepath.Dir(path), Options{}); e == nil || loaded != nil || !bytes.Equal(readClearBytes(t, path), raw) {
		t.Fatal("conflicting backup replaced")
	}
}
func TestSharedIdentityScopeAndClearOccurrence(t *testing.T) {
	s, c, key := sharedFixture(t, true)
	req := sharedRequest(c, key, 1, "new")
	for _, mutate := range []func(*domain.EditRequest){func(r *domain.EditRequest) { r.Sender = r.Recipient }, func(r *domain.EditRequest) { r.Pairing = strings.Repeat("e", 64) }, func(r *domain.EditRequest) { r.Hash = strings.Repeat("f", 64) }} {
		bad := req
		mutate(&bad)
		if reply, e := s.ReceiveSharedEdit(c, bad); e == nil || reply.Result == "applied" {
			t.Fatal("forged edit admitted")
		}
	}
	clear := prepareIncoming(t, s, c, 1)
	if _, e := s.ReceiveClear(c, clear); e != nil {
		t.Fatal(e)
	}
	// A delayed original replay may not re-grant edit authority after clear.
	o := &domain.EditOriginal{Scope: "direct", ID: "original", Nonce: strings.Repeat("d", 32), Author: c.Remote, Recipient: c.Owner, Body: "original body", Timestamp: 123, Reply: "quoted"}
	s.InsertMemory(c.Peer, &domain.MessagePayload{ID: o.ID, Type: "text", Body: o.Body, Timestamp: o.Timestamp, EditProvenance: o})
	if reply, e := s.ReceiveSharedEdit(c, req); e != nil || reply.Result != "unavailable" {
		t.Fatal("clear invalidation revived")
	}
}
