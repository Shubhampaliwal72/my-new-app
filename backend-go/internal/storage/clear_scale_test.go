package storage

import (
	"fmt"
	"os"
	"runtime"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

// A bounded fixture measurement, not an office-scale performance guarantee.
func TestClearTenThousandMessageScope(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	s.Mu.Lock()
	for i := 0; i < 10000; i++ {
		s.Messages[ctx.Peer] = append(s.Messages[ctx.Peer], &domain.MessagePayload{ID: fmt.Sprintf("row-%05d", i), Type: "text", Body: "large-history fixture"})
	}
	s.Mu.Unlock()
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	start := time.Now()
	r := prepareIncoming(t, s, ctx, 1)
	prepared, err := os.Stat(s.DataFile)
	if err != nil {
		t.Fatal(err)
	}
	clearMessage(t, s, ctx.Peer, "newer")
	if _, err = s.ReceiveClear(ctx, r); err != nil {
		t.Fatal(err)
	}
	runtime.ReadMemStats(&after)
	if got := s.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "newer" {
		t.Fatal("large scope lost newer arrival")
	}
	t.Logf("10000 rows: prepare+commit=%s allocated=%d bytes preparedSnapshot=%d bytes; local manifests never transmitted", time.Since(start), after.TotalAlloc-before.TotalAlloc, prepared.Size())
}
