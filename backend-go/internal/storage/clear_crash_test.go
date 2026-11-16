package storage

import (
	"errors"
	"os"
	"os/exec"
	"testing"
)

// An abrupt process exit skips cleanup and the persistence writer's final
// flush. This tests process-crash boundaries, not physical power removal.
func TestClearAbruptProcessHelper(t *testing.T) {
	if os.Getenv("LYMORA_CLEAR_CRASH_FIXTURE") != "1" {
		t.Skip("subprocess fixture only")
	}
	s, ctx := clearFixture(t, os.Getenv("LYMORA_CLEAR_CRASH_DIR"))
	if os.Getenv("LYMORA_CLEAR_CRASH_PHASE") == "prepare" {
		prepareIncoming(t, s, ctx, 1)
	} else {
		op := s.Clear.Operations["in:"+ctx.Remote]
		r := op.Request
		r.Action, r.Token, r.Digest = "commit", op.Token, op.Digest
		if _, err := s.ReceiveClear(ctx, r); err != nil {
			t.Fatal(err)
		}
	}
	os.Exit(47)
}

func TestClearPreparedAndAppliedScopesSurviveAbruptProcessExit(t *testing.T) {
	for _, phase := range []string{"prepare", "commit"} {
		t.Run(phase, func(t *testing.T) {
			dir := t.TempDir()
			s, ctx := clearFixture(t, dir)
			clearMessage(t, s, ctx.Peer, "A")
			if phase == "commit" {
				prepareIncoming(t, s, ctx, 1)
				clearMessage(t, s, ctx.Peer, "C")
			}
			stopClearStore(s)
			child := exec.Command(os.Args[0], "-test.run=^TestClearAbruptProcessHelper$")
			child.Env = append(os.Environ(), "LYMORA_CLEAR_CRASH_FIXTURE=1", "LYMORA_CLEAR_CRASH_DIR="+dir, "LYMORA_CLEAR_CRASH_PHASE="+phase)
			output, err := child.CombinedOutput()
			var exited *exec.ExitError
			if !errors.As(err, &exited) || exited.ExitCode() != 47 {
				t.Fatalf("crash fixture failed: %v %s", err, output)
			}
			reloaded, _ := clearFixture(t, dir)
			if phase == "prepare" {
				clearMessage(t, reloaded, ctx.Peer, "C")
			}
			op := reloaded.Clear.Operations["in:"+ctx.Remote]
			r := op.Request
			r.Action, r.Token, r.Digest = "commit", op.Token, op.Digest
			for i := 0; i < 2; i++ {
				if _, err = reloaded.ReceiveClear(ctx, r); err != nil {
					t.Fatal(err)
				}
			}
			if got := reloaded.GetMessages(ctx.Peer); len(got) != 1 || got[0].ID != "C" {
				t.Fatal("crash recovery broadened/replayed deletion")
			}
		})
	}
}
