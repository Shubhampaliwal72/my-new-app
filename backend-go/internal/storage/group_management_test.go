package storage_test

import (
	"path/filepath"
	"reflect"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupManagementRollsBackHistoryAndLocalEditsOnDiskFailure(t *testing.T) {
	s := featureStore(t, t.TempDir())
	id := "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	message := domain.GroupMessage{ID: "original", Body: "Keep the original", Outgoing: true, Status: "DELIVERED"}
	s.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: id, Revision: 1, ClosedAt: 1}, SelfID: "me", Messages: []domain.GroupMessage{message}})
	if _, err := s.EditLocalMessage(domain.LocalEditRequest{PeerID: "group:" + id, MessageID: message.ID, Body: "Local correction"}); err != nil {
		t.Fatal(err)
	}
	before, _ := s.GetGroupRecord(id)
	history, _ := s.LocalGroupHistory(id)
	path := s.PersistenceWriter.DataFile
	s.PersistenceWriter.DataFile = filepath.Join(t.TempDir(), "missing", "db.json")
	defer func() { s.PersistenceWriter.DataFile = path }()
	change := domain.CopyGroupRecord(before)
	change.Hidden = true
	if err := s.CommitGroupState(change, nil); err == nil {
		t.Fatal("an unsaved deletion reported success")
	}
	after, _ := s.GetGroupRecord(id)
	afterHistory, err := s.LocalGroupHistory(id)
	if err != nil || !reflect.DeepEqual(before, after) || !reflect.DeepEqual(history, afterHistory) {
		t.Fatal("failed deletion changed the group or lost local edits")
	}
}
