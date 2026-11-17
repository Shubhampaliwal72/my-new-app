package storage

import (
	"bytes"
	"fmt"
	"reflect"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupConsentAndRevisionFailuresPreserveStateAndRestart(t *testing.T) {
	for _, stage := range []string{"write", "sync", "close", "rename", "after-rename"} {
		t.Run(stage, func(t *testing.T) {
			dir := t.TempDir()
			s, _ := clearFixture(t, dir)
			original := domain.GroupRecord{Group: domain.Group{ID: "group", Revision: 1}, SelfID: "self", PendingApproval: true, Messages: []domain.GroupMessage{{ID: "A", Body: "preserve"}}}
			s.PutGroupRecord(original)
			baseline, _ := s.GetGroupRecord("group")
			if err := s.PersistenceWriter.FlushAtomic(); err != nil {
				t.Fatal(err)
			}
			before := readClearBytes(t, s.DataFile)
			candidate := domain.CopyGroupRecord(original)
			candidate.Group.Revision = 2
			candidate.PendingApproval = false
			s.Options.HistoryIOFault = func(at string) error {
				if at == stage {
					return fmt.Errorf("fixture %s", stage)
				}
				return nil
			}
			if err := s.CommitGroupState(candidate, nil); err == nil {
				t.Fatal("failed write claimed success")
			}
			live, _ := s.GetGroupRecord("group")
			if !reflect.DeepEqual(live.Messages, baseline.Messages) || !live.PendingApproval || live.Group.Revision != 1 {
				t.Fatal("failure exposed candidate or lost history")
			}
			disk := readClearBytes(t, s.DataFile)
			if stage != "after-rename" && !bytes.Equal(before, disk) {
				t.Fatal("failure changed original bytes")
			}
			s.Options.HistoryIOFault = nil
			if stage == "after-rename" && s.PersistenceWriter.FlushAtomic() == nil {
				t.Fatal("uncertain group replacement allowed stale flush")
			}
			stopClearStore(s)
			reloaded, _ := clearFixture(t, dir)
			got, _ := reloaded.GetGroupRecord("group")
			want := uint64(1)
			if stage == "after-rename" {
				want = 2
			}
			if got.Group.Revision != want || len(got.Messages) != 1 {
				t.Fatal("restart lost saved revision/history")
			}
			if stage != "after-rename" {
				if err := reloaded.PutSecureGroup(candidate); err != nil {
					t.Fatal("safe retry failed", err)
				}
			}
		})
	}
}
