package storage

import (
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

type clearPublisher struct{}

func readClearBytes(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return data
}
func (clearPublisher) BroadcastTopic(string, interface{}) {}

func clearFixture(t *testing.T, dir string) (*Store, domain.ClearContext) {
	t.Helper()
	s, err := New(dir, Options{Publisher: clearPublisher{}, Debounce: time.Hour})
	if err != nil {
		t.Fatal(err)
	}
	s.StrictIdentity = true
	t.Cleanup(func() { stopClearStore(s) })
	ctx := domain.ClearContext{Owner: "device-v1-" + strings.Repeat("a", 64), Remote: "device-v1-" + strings.Repeat("b", 64), Peer: "192.0.2.2:9001", Pairing: strings.Repeat("c", 64)}
	if err = s.SetClearOwner(ctx.Owner); err != nil {
		t.Fatal(err)
	}
	return s, ctx
}
func stopClearStore(s *Store) {
	select {
	case <-s.PersistenceWriter.DoneCh:
		return
	default:
		close(s.PersistenceWriter.StopCh)
		<-s.PersistenceWriter.DoneCh
	}
}
func clearMessage(t *testing.T, s *Store, peer, id string) {
	t.Helper()
	if !s.InsertMemory(peer, &domain.MessagePayload{ID: id, Type: "text", Body: id, From: "peer", To: "local", Status: "DELIVERED"}) {
		t.Fatal("fixture insertion failed")
	}
}
func clearRequest(ctx domain.ClearContext, n uint64) domain.ClearRequest {
	return domain.ClearRequest{Kind: "clear-conversation", Version: 1, Action: "prepare", ID: fmt.Sprintf("%032x", n), Sequence: strconv.FormatUint(n, 10), Sender: ctx.Remote, Recipient: ctx.Owner, Pairing: ctx.Pairing}
}
func prepareIncoming(t *testing.T, s *Store, ctx domain.ClearContext, n uint64) domain.ClearRequest {
	t.Helper()
	r := clearRequest(ctx, n)
	reply, err := s.ReceiveClear(ctx, r)
	if err != nil {
		t.Fatal(err)
	}
	r.Action, r.Token, r.Digest = "commit", reply.Token, reply.Digest
	return r
}

func TestScopedClearDelayedDuplicateRestartAndReusedMessageID(t *testing.T) {
	dir := t.TempDir()
	s, ctx := clearFixture(t, dir)
	clearMessage(t, s, ctx.Peer, "A")
	clearMessage(t, s, "192.0.2.2:9002", "unrelated")
	r := prepareIncoming(t, s, ctx, 1)
	clearMessage(t, s, ctx.Peer, "C-newer")
	dup, err := s.ReceiveClear(ctx, clearRequest(ctx, 1))
	if err != nil || dup.Token != r.Token || dup.Digest != r.Digest || dup.Count != 1 {
		t.Fatal("duplicate prepare expanded scope", err)
	}
	if _, err = s.ReceiveClear(ctx, r); err != nil {
		t.Fatal(err)
	}
	if got := s.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "C-newer" {
		t.Fatal("delayed first clear removed a newer message")
	}
	if len(s.GetMessages("192.0.2.2:9002")) != 1 {
		t.Fatal("another port/conversation was cleared")
	}
	clearMessage(t, s, ctx.Peer, "A") // Reuse public ID; storage assigns a new instance.
	if err = s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	stopClearStore(s)
	reloaded, _ := clearFixture(t, dir)
	for i := 0; i < 3; i++ {
		reply, e := reloaded.ReceiveClear(ctx, r)
		if e != nil || reply.Result != "already-applied" {
			t.Fatal("restart lost replay outcome", e)
		}
	}
	if len(reloaded.GetMessages(ctx.Peer)) != 2 {
		t.Fatal("replay cleared newer or reused-ID content")
	}
	// Reusing an old ID before its original prepared clear commits is safe too.
	late := prepareIncoming(t, reloaded, ctx, 2)
	reloaded.ClearMessages(ctx.Peer)
	clearMessage(t, reloaded, ctx.Peer, "A")
	if _, err = reloaded.ReceiveClear(ctx, late); err != nil {
		t.Fatal(err)
	}
	if got := reloaded.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "A" {
		t.Fatal("old manifest matched a new message instance")
	}
}

func TestScopedClearRejectsOutOfOrderConflictExpiredAndWrongContext(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	clearMessage(t, s, ctx.Peer, "A")
	old := prepareIncoming(t, s, ctx, 1)
	current := prepareIncoming(t, s, ctx, 1002)
	clearMessage(t, s, ctx.Peer, "newer")
	for _, r := range []domain.ClearRequest{old, clearRequest(ctx, 1)} {
		if _, err := s.ReceiveClear(ctx, r); err == nil {
			t.Fatal("stale request accepted after high-water advancement")
		}
	}
	for _, mutate := range []func(*domain.ClearRequest){func(r *domain.ClearRequest) { r.ID = strings.Repeat("f", 32) }, func(r *domain.ClearRequest) { r.Token = strings.Repeat("f", 32) }, func(r *domain.ClearRequest) { r.Digest = strings.Repeat("f", 64) }, func(r *domain.ClearRequest) { r.Pairing = strings.Repeat("f", 64) }, func(r *domain.ClearRequest) { r.Recipient = r.Sender }, func(r *domain.ClearRequest) { r.Sequence = "01002" }, func(r *domain.ClearRequest) { r.Version = 2 }} {
		bad := current
		mutate(&bad)
		if _, err := s.ReceiveClear(ctx, bad); err == nil {
			t.Fatal("invalid control accepted")
		}
	}
	if len(s.GetMessages(ctx.Peer)) != 2 {
		t.Fatal("denied requests changed history")
	}
	if _, err := s.ReceiveClear(ctx, current); err != nil {
		t.Fatal(err)
	}
	if got := s.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "newer" {
		t.Fatal("authorized scope was widened")
	}
	expired := prepareIncoming(t, s, ctx, 1003)
	s.Mu.Lock()
	op := s.Clear.Operations["in:"+ctx.Remote]
	op.ExpiresAt = 1
	s.Clear.Operations["in:"+ctx.Remote] = op
	s.Mu.Unlock()
	if _, err := s.ReceiveClear(ctx, expired); err == nil {
		t.Fatal("expired scope accepted")
	}
	if _, err := s.ReceiveClear(ctx, clearRequest(ctx, 1003)); err == nil {
		t.Fatal("expired prepare silently captured a new scope")
	}
}

func TestLocalClearReservationCASAndRestartPause(t *testing.T) {
	dir := t.TempDir()
	s, ctx := clearFixture(t, dir)
	clearMessage(t, s, ctx.Peer, "A")
	id := strings.Repeat("d", 32)
	op, err := s.PrepareClear(ctx, "everyone", id, "0")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = s.PrepareClear(ctx, "everyone", strings.Repeat("e", 32), "0"); err == nil {
		t.Fatal("stale local revision was admitted")
	}
	_, err = s.UpdateClear(ctx, "everyone", id, func(op *domain.ClearOperation) error {
		op.RemoteToken = strings.Repeat("e", 32)
		op.RemoteDigest = strings.Repeat("e", 64)
		op.State = "prepared"
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	clearMessage(t, s, ctx.Peer, "newer")
	view, err := s.CommitLocalClear(ctx, "everyone", id)
	if err != nil || view.State != "pending" || view.PeerConfirmed {
		t.Fatal("queue acceptance claimed peer confirmation", err)
	}
	stopClearStore(s)
	reloaded, _ := clearFixture(t, dir)
	review, err := reloaded.ClearCurrent(ctx, "everyone")
	if err != nil || review.State != "not-confirmed" || !review.LocalCleared || review.PeerConfirmed {
		t.Fatal("restart auto-resumed or confirmed destructive work", err)
	}
	stored, err := reloaded.ClearOperation(ctx, "everyone", id)
	if err != nil || stored.Request.Sequence != op.Request.Sequence || stored.Token != op.Token {
		t.Fatal("restart changed operation/scope", err)
	}
	if got := reloaded.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "newer" {
		t.Fatal("local snapshot clear removed newer content")
	}
	if _, err = reloaded.PrepareClear(ctx, "everyone", strings.Repeat("e", 32), "0"); err == nil {
		t.Fatal("old HTTP retry allocated another sequence")
	}
	wrong := ctx
	wrong.Pairing = strings.Repeat("f", 64)
	if _, err = reloaded.CommitLocalClear(wrong, "everyone", id); err == nil {
		t.Fatal("clear retargeted to a new pairing generation")
	}
}

func TestClearFaultsPreserveBytesMemoryAndRecovery(t *testing.T) {
	for _, stage := range []string{"write", "sync", "close", "rename"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			s, ctx := clearFixture(t, dir)
			clearMessage(t, s, ctx.Peer, "A")
			r := prepareIncoming(t, s, ctx, 1)
			clearMessage(t, s, ctx.Peer, "C")
			if err := s.PersistenceWriter.FlushAtomic(); err != nil {
				t.Fatal(err)
			}
			before := readClearBytes(t, s.DataFile)
			s.Options.HistoryIOFault = func(point string) error {
				if point == stage {
					return fmt.Errorf("fixture %s failure", stage)
				}
				return nil
			}
			if _, err := s.ReceiveClear(ctx, r); err == nil {
				t.Fatal("failed transaction acknowledged")
			}
			if got := readClearBytes(t, s.DataFile); string(got) != string(before) {
				t.Fatal("failed commit changed original bytes")
			}
			if len(s.GetMessages(ctx.Peer)) != 2 {
				t.Fatal("failed commit was visible in memory")
			}
			s.Options.HistoryIOFault = nil
			stopClearStore(s)
			reloaded, _ := clearFixture(t, dir)
			if _, err := reloaded.ReceiveClear(ctx, r); err != nil {
				t.Fatal(err)
			}
			if got := reloaded.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "C" {
				t.Fatal("recovery lost newer content")
			}
			files, _ := filepath.Glob(filepath.Join(dir, ".history-commit-*"))
			if len(files) != 0 {
				t.Fatal("temporary history leaked")
			}
		})
	}
}
