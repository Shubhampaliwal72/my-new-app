package storage

import (
	"bytes"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func TestClearV4MigrationExactBackupFailureAndRecovery(t *testing.T) {
	for _, stage := range []string{"write", "sync", "close", "rename"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			path := filepath.Join(dir, "messengerdb.json")
			original := []byte("{\n \"schemaVersion\":3, \"messages\":{\"peer\":[{\"id\":\"keep\",\"body\":\"original\",\"type\":\"text\"}]}}\n")
			if err := os.WriteFile(path, original, 0600); err != nil {
				t.Fatal(err)
			}
			fault := func(point string) error {
				if point == stage {
					return fmt.Errorf("fixture failure")
				}
				return nil
			}
			if s, err := New(dir, Options{HistoryIOFault: fault}); err == nil || s != nil {
				t.Fatal("failed migration started writer")
			}
			if !bytes.Equal(readClearBytes(t, path), original) || !bytes.Equal(readClearBytes(t, path+".before-durable-clear-v4.bak"), original) {
				t.Fatal("original or backup changed")
			}
			s, err := New(dir, Options{Debounce: time.Hour})
			if err != nil {
				t.Fatal(err)
			}
			defer stopClearStore(s)
			data := readClearBytes(t, path)
			var d historySnapshot
			if json.Unmarshal(data, &d) != nil || d.SchemaVersion != historySchemaVersion || validateClearState(&d) != nil || d.Messages["peer"][0].Body != "original" {
				t.Fatal("invalid migration")
			}
			if !bytes.Equal(readClearBytes(t, path+".before-durable-clear-v4.bak"), original) {
				t.Fatal("recovery replaced backup")
			}
		})
	}
}

func TestClearV4InvalidStateAndConflictingBackupNeverOverwritten(t *testing.T) {
	dir := t.TempDir()
	s, ctx := clearFixture(t, dir)
	clearMessage(t, s, ctx.Peer, "keep")
	prepareIncoming(t, s, ctx, 1)
	stopClearStore(s)
	valid := readClearBytes(t, s.DataFile)
	for _, mutate := range []func(map[string]interface{}){
		func(v map[string]interface{}) { delete(v, "clearState") },
		func(v map[string]interface{}) { v["clearState"] = nil },
		func(v map[string]interface{}) { v["clearState"].(map[string]interface{})["epoch"] = "invalid" },
		func(v map[string]interface{}) { v["clearState"].(map[string]interface{})["next"] = -1 },
		func(v map[string]interface{}) {
			v["clearState"].(map[string]interface{})["operations"] = map[string]interface{}{"in:bad": map[string]interface{}{"state": "applied"}}
		},
		func(v map[string]interface{}) { v["schemaVersion"] = historySchemaVersion + 1 },
	} {
		var data map[string]interface{}
		_ = json.Unmarshal(valid, &data)
		mutate(data)
		bad, _ := json.Marshal(data)
		_ = os.WriteFile(s.DataFile, bad, 0600)
		if loaded, err := New(dir, Options{}); err == nil || loaded != nil {
			t.Fatal("invalid v4 state accepted")
		}
		if !bytes.Equal(readClearBytes(t, s.DataFile), bad) {
			t.Fatal("invalid original overwritten")
		}
	}
	backupDir := t.TempDir()
	path := filepath.Join(backupDir, "messengerdb.json")
	original := []byte(`{"schemaVersion":3,"messages":{}}`)
	_ = os.WriteFile(path, original, 0600)
	_ = os.WriteFile(path+".before-durable-clear-v4.bak", []byte("different evidence"), 0600)
	if loaded, err := New(backupDir, Options{}); err == nil || loaded != nil {
		t.Fatal("conflicting backup replaced")
	}
	if !bytes.Equal(readClearBytes(t, path), original) || string(readClearBytes(t, path+".before-durable-clear-v4.bak")) != "different evidence" {
		t.Fatal("conflict evidence changed")
	}
}

func TestMissingHistoryWithRetainedTrustCannotResetClearLedger(t *testing.T) {
	dir := t.TempDir()
	_ = os.WriteFile(filepath.Join(dir, "trust-v1.json"), []byte(`{"version":2}`), 0600)
	if loaded, err := New(dir, Options{}); err == nil || loaded != nil {
		t.Fatal("missing history silently reset replay state")
	}
	if _, err := os.Stat(filepath.Join(dir, "messengerdb.json")); !os.IsNotExist(err) {
		t.Fatal("replacement empty history created")
	}
}

func TestClearOwnerFailureBlocksShutdownWrite(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	clearMessage(t, s, ctx.Peer, "keep")
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	before := readClearBytes(t, s.DataFile)
	if err := s.SetClearOwner("device-v1-" + strings.Repeat("e", 64)); err == nil {
		t.Fatal("replacement history owner accepted")
	}
	stopClearStore(s)
	if !bytes.Equal(readClearBytes(t, s.DataFile), before) {
		t.Fatal("failed startup owner check allowed shutdown overwrite")
	}
}

func TestScopedClearConcurrentArrivalIsSerializedAndNeverRolledBack(t *testing.T) {
	for _, fail := range []bool{false, true} {
		t.Run(fmt.Sprint(fail), func(t *testing.T) {
			s, ctx := clearFixture(t, t.TempDir())
			clearMessage(t, s, ctx.Peer, "A")
			r := prepareIncoming(t, s, ctx, 1)
			entered, release := make(chan struct{}), make(chan struct{})
			var once sync.Once
			defer once.Do(func() { close(release) })
			s.Options.HistoryIOFault = func(stage string) error {
				if stage == "write" {
					close(entered)
					<-release
					if fail {
						return fmt.Errorf("injected write failure")
					}
				}
				return nil
			}
			finished := make(chan error, 1)
			go func() { _, err := s.ReceiveClear(ctx, r); finished <- err }()
			<-entered
			arrived := make(chan bool, 1)
			go func() {
				arrived <- s.InsertMemory(ctx.Peer, &domain.MessagePayload{ID: "C", Type: "text", Body: "newer"})
			}()
			select {
			case <-arrived:
				t.Fatal("arrival interleaved with tentative commit")
			case <-time.After(20 * time.Millisecond):
			}
			once.Do(func() { close(release) })
			err := <-finished
			if (err != nil) != fail {
				t.Fatal("wrong transaction result", err)
			}
			if !<-arrived {
				t.Fatal("concurrent arrival lost")
			}
			s.Options.HistoryIOFault = nil
			want := 1
			if fail {
				want = 2
			}
			if len(s.GetMessages(ctx.Peer)) != want {
				t.Fatal("arrival was overwritten by commit/rollback")
			}
		})
	}
}

func TestClearManifestAndInstanceMetadataNeverLeakIntoLANFrames(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	clearMessage(t, s, ctx.Peer, "private")
	m := s.GetMessages(ctx.Peer)[0]
	if !strings.HasPrefix(m.HistoryInstance, s.Clear.Epoch) {
		t.Fatal("missing local instance metadata")
	}
	for _, value := range []interface{}{m, *m} {
		wire, err := protocol.EncodeFrame(value)
		if err != nil || bytes.Contains(wire, []byte("historyInstance")) || bytes.Contains(wire, []byte(s.Clear.Epoch)) {
			t.Fatal("local instance metadata leaked into LAN frame", err)
		}
	}
	local := domain.ClearContext{Owner: ctx.Owner, Peer: ctx.Peer}
	op, err := s.PrepareClear(local, "me", strings.Repeat("a", 32), "0")
	if err != nil || len(op.Instances) != 1 {
		t.Fatal("local review failed", err)
	}
}
