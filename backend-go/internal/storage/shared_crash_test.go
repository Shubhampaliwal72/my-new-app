package storage

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

func TestSharedAbruptProcessRecovery(t *testing.T) {
	if dir := os.Getenv("LYMORA_M02_CRASH_PROFILE"); dir != "" {
		// The parent supplies only its own disposable temp fixture directory.
		phase := os.Getenv("LYMORA_M02_CRASH_PHASE")
		s, e := New(dir, Options{Debounce: time.Hour})
		if e != nil {
			t.Fatal(e)
		}
		c := domain.ClearContext{Owner: "device-v1-" + strings.Repeat("a", 64), Remote: "device-v1-" + strings.Repeat("b", 64), Peer: "192.0.2.2:9001", Pairing: strings.Repeat("c", 64)}
		var key string
		for id := range s.SharedEdits.Records {
			key = id
		}
		if phase == "author-accepted" {
			queueShared(t, s, c, "0", "durable author intent")
			os.Exit(77)
		}
		s.Options.HistoryIOFault = func(stage string) error {
			if phase == stage {
				os.Exit(77)
			}
			return nil
		}
		if _, e = s.ReceiveSharedEdit(c, sharedRequest(c, key, 1, "durable receiver edit")); e != nil {
			t.Fatal(e)
		}
		t.Fatal("crash hook did not fire")
	}
	for _, phase := range []string{"rename", "after-rename", "author-accepted"} {
		t.Run(phase, func(t *testing.T) {
			s, c, key := sharedFixture(t, phase != "author-accepted")
			dir := filepath.Dir(s.DataFile)
			if e := s.PersistenceWriter.FlushAtomic(); e != nil {
				t.Fatal(e)
			}
			stopClearStore(s)
			process := exec.Command(os.Args[0], "-test.run=^TestSharedAbruptProcessRecovery$")
			process.Env = append(os.Environ(), "LYMORA_M02_CRASH_PROFILE="+dir, "LYMORA_M02_CRASH_PHASE="+phase)
			output, e := process.CombinedOutput()
			if exit, ok := e.(*exec.ExitError); !ok || exit.ExitCode() != 77 {
				t.Fatalf("crash fixture %v %s", e, output)
			}
			reopened, e := New(dir, Options{Debounce: time.Hour})
			if e != nil {
				t.Fatal(e)
			}
			defer stopClearStore(reopened)
			expected := "1"
			if phase == "rename" {
				expected = "0"
			}
			if r := reopened.SharedEdits.Records[key]; r.Revision != expected {
				t.Fatalf("wrong recovered revision %+v", r)
			}
			if phase == "author-accepted" && len(reopened.PendingSharedEdits()) != 1 {
				t.Fatal("author intent lost after abrupt exit")
			}
			if phase == "after-rename" {
				reply, e := reopened.ReceiveSharedEdit(c, sharedRequest(c, key, 1, "durable receiver edit"))
				if e != nil || reply.Result != "already-applied" {
					t.Fatal("lost ACK not idempotent")
				}
			}
		})
	}
}

func TestSharedCapacityRefusesBeforeChangingTextAndPermitsExplicitSupersession(t *testing.T) {
	s, c, _ := sharedFixture(t, false)
	for n := 0; n < 65; n++ {
		id := fmt.Sprintf("original-%d", n)
		o := &domain.EditOriginal{Scope: "direct", ID: id, Nonce: fmt.Sprintf("%032x", n+1), Author: c.Owner, Recipient: c.Remote, Body: "raw", Timestamp: int64(n + 1)}
		m := &domain.MessagePayload{ID: id, Type: "text", Body: o.Body, Timestamp: o.Timestamp, EditOrigin: &domain.EditOrigin{Version: 1, Nonce: o.Nonce}, EditProvenance: o, DeviceID: c.Owner, TargetDeviceID: c.Remote, Outgoing: true, Status: "DELIVERED"}
		if !s.InsertMemory(c.Peer, m) {
			t.Fatal("fixture insert")
		}
		req := domain.SharedEditSave{PeerID: c.Peer, MessageID: id, Body: "new author text", ExpectedRevision: "0"}
		e := s.QueueSharedEdit(c, req, map[string]domain.ClearContext{c.Remote: c})
		if n < 64 && e != nil {
			t.Fatal(e)
		}
		if n == 64 && (e == nil || s.SharedEdits.Records[domain.EditFingerprint(*o)].Revision != "0") {
			t.Fatal("capacity altered text or evicted intent")
		}
	}
	if len(s.PendingSharedEdits()) != 64 {
		t.Fatal("capacity not bounded")
	}
	req := domain.SharedEditSave{PeerID: c.Peer, MessageID: "original-0", Body: "explicitly superseded", ExpectedRevision: "1"}
	if e := s.QueueSharedEdit(c, req, map[string]domain.ClearContext{c.Remote: c}); e != nil {
		t.Fatal(e)
	}
	if len(s.PendingSharedEdits()) != 64 {
		t.Fatal("supersession duplicated/evicted jobs")
	}
}
