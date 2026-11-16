package storage

import (
	"fmt"
	"testing"
)

func TestClearPostReplacementFailureBlocksStaleWriterUntilRestart(t *testing.T) {
	dir := t.TempDir()
	s, ctx := clearFixture(t, dir)
	clearMessage(t, s, ctx.Peer, "A")
	r := prepareIncoming(t, s, ctx, 1)
	clearMessage(t, s, ctx.Peer, "C")
	s.Options.HistoryIOFault = func(stage string) error {
		if stage == "after-rename" {
			return fmt.Errorf("durability barrier unavailable")
		}
		return nil
	}
	if _, err := s.ReceiveClear(ctx, r); err == nil {
		t.Fatal("uncertain commit acknowledged")
	}
	committed := readClearBytes(t, s.DataFile)
	s.Options.HistoryIOFault = nil
	if err := s.PersistenceWriter.FlushAtomic(); err == nil {
		t.Fatal("stale memory may overwrite replacement")
	}
	stopClearStore(s)
	if string(readClearBytes(t, s.DataFile)) != string(committed) {
		t.Fatal("shutdown overwrote uncertain commit")
	}
	reloaded, _ := clearFixture(t, dir)
	if _, err := reloaded.ReceiveClear(ctx, r); err != nil {
		t.Fatal(err)
	}
	if got := reloaded.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "C" {
		t.Fatal("restart lost ledger or newer message")
	}
}
