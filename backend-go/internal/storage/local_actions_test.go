package storage_test

import (
	"bytes"
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/httpapi"
	"github.com/yourname/messenger-backend/internal/protocol"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
)

func TestLocalEditPreservesOriginalWireAndReloadsWithRevision(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	peer := "192.0.2.2:8889"
	s.InsertMemory(peer, &domain.MessagePayload{ID: "own", Body: "original wire text", Type: "text", From: "me", To: peer, Outgoing: true, Status: "DELIVERED", Timestamp: 1})
	req := domain.LocalEditRequest{PeerID: peer, MessageID: "own", Body: "corrected local text"}
	edit, err := s.EditLocalMessage(req)
	if err != nil || edit.Revision != 1 {
		t.Fatalf("edit %+v %v", edit, err)
	}
	if _, err = s.EditLocalMessage(req); err == nil {
		t.Fatal("stale editor overwrote a newer edit")
	}
	raw := s.GetMessages(peer)[0]
	wire, err := protocol.EncodeFrame(raw)
	if err != nil || !bytes.Contains(wire, []byte("original wire text")) || bytes.Contains(wire, []byte("corrected local text")) || bytes.Contains(wire, []byte("localEdit")) {
		t.Fatalf("local override leaked into LAN frame: %s", wire)
	}
	view := s.LocalMessageHistory(peer)
	if view[0].Body != "original wire text" || view[0].DisplayBody() != req.Body {
		t.Fatal("local view destroyed original text")
	}
	result, err := s.Search(domain.SearchQuery{Text: "corrected"})
	if err != nil || result.Total != 1 || result.Results[0].Message.DisplayBody() != req.Body {
		t.Fatalf("local search %+v %v", result, err)
	}
	result.Results[0].Message.LocalEdit.Body = "caller-owned copy"
	if next, _ := s.Search(domain.SearchQuery{Text: "corrected"}); next.Results[0].Message.DisplayBody() != req.Body {
		t.Fatal("search result aliases the cached local edit")
	}
	stopFeatureStore(s)
	restored := featureStore(t, dir)
	if got := restored.LocalMessageHistory(peer)[0]; got.LocalEdit == nil || got.LocalEdit.Revision != 1 || got.DisplayBody() != req.Body || got.Body != raw.Body {
		t.Fatalf("edit not restored: %+v", got)
	}
	req.ExpectedRevision = 1
	req.Body = raw.Body
	if _, err = restored.EditLocalMessage(req); err != nil {
		t.Fatal(err)
	}
	if got := restored.LocalMessageHistory(peer)[0]; got.DisplayBody() != raw.Body || got.LocalEdit.Revision != 2 {
		t.Fatal("restore lost monotonic revision")
	}
}

func TestLocalEditRejectsWrongConversationIncomingPendingFilesAndInvalidText(t *testing.T) {
	s := featureStore(t, t.TempDir())
	peer := "peer"
	for _, message := range []*domain.MessagePayload{
		{ID: "incoming", Body: "text", Type: "text", Outgoing: false, Status: "DELIVERED"},
		{ID: "pending", Body: "text", Type: "text", Outgoing: true, Status: "SENDING"},
		{ID: "file", Body: "text", Type: "FILE", Outgoing: true, Status: "DELIVERED", FileAttachment: &domain.FileAttachment{ID: "f"}},
		{ID: "valid", Body: "text", Type: "text", Outgoing: true, Status: "DELIVERED"},
	} {
		s.InsertMemory(peer, message)
	}
	for _, req := range []domain.LocalEditRequest{
		{PeerID: peer, MessageID: "incoming", Body: "no"}, {PeerID: peer, MessageID: "pending", Body: "no"}, {PeerID: peer, MessageID: "file", Body: "no"},
		{PeerID: "other", MessageID: "valid", Body: "no"}, {PeerID: peer, MessageID: "valid", Body: " "}, {PeerID: peer, MessageID: "valid", Body: strings.Repeat("x", 20001)},
	} {
		if _, err := s.EditLocalMessage(req); err == nil {
			t.Fatalf("unexpected edit accepted: %s/%s", req.PeerID, req.MessageID)
		}
	}
}

func TestLocalEditConcurrentRevisionHasOneWinner(t *testing.T) {
	s := featureStore(t, t.TempDir())
	s.InsertMemory("peer", &domain.MessagePayload{ID: "message", Body: "original", Type: "text", Outgoing: true, Status: "DELIVERED"})
	var wins int32
	var group sync.WaitGroup
	for i := 0; i < 8; i++ {
		group.Add(1)
		go func() {
			defer group.Done()
			if _, err := s.EditLocalMessage(domain.LocalEditRequest{PeerID: "peer", MessageID: "message", Body: "local"}); err == nil {
				atomic.AddInt32(&wins, 1)
			}
		}()
	}
	group.Wait()
	if wins != 1 || s.LocalMessageHistory("peer")[0].LocalEdit.Revision != 1 {
		t.Fatal("concurrent editors lost revision protection")
	}
}

func TestLocalGroupDeletionPersistsHidesSearchAndRejectsReplay(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	id := strings.Repeat("a", 32)
	m := domain.GroupMessage{ID: "group-message", GroupID: id, Body: "remove from my view", Outgoing: true, Status: "DELIVERED", SenderID: "me", SenderName: "You", Timestamp: 1}
	envelope := &domain.MessagePayload{ID: "queued-envelope", Body: "keep delivery", Status: "SENDING"}
	s.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: id, Name: "Team"}, SelfID: "me", Messages: []domain.GroupMessage{m}, Outbox: map[string]*domain.MessagePayload{envelope.ID: envelope}})
	if _, err := s.EditLocalMessage(domain.LocalEditRequest{PeerID: "group:" + id, MessageID: m.ID, Body: "local group text"}); err != nil {
		t.Fatal(err)
	}
	if raw, _ := s.GetGroupRecord(id); raw.Messages[0].Body != m.Body {
		t.Fatal("group original changed")
	}
	if err := s.DeleteLocalGroupMessage(id, m.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteLocalGroupMessage(id, m.ID); err != nil {
		t.Fatal("idempotent group deletion failed")
	}
	if s.InsertGroupMessage(id, m, nil) {
		t.Fatal("late group replay resurrected deleted bubble")
	}
	if result, _ := s.Search(domain.SearchQuery{Text: "remove"}); result.Total != 0 {
		t.Fatal("deleted group message remains searchable")
	}
	raw, _ := s.GetGroupRecord(id)
	if len(raw.Messages) != 0 || raw.Outbox[envelope.ID].Body != envelope.Body {
		t.Fatal("deleting local bubble cancelled another member's delivery")
	}
	if !s.InsertMemory("peer", &domain.MessagePayload{ID: m.ID, Body: "separate direct chat", Type: "text"}) {
		t.Fatal("group deletion affected direct history with the same message ID")
	}
	stopFeatureStore(s)
	restored := featureStore(t, dir)
	views, err := restored.LocalGroupHistory(id)
	if err != nil || len(views) != 1 || views[0].DeletedAt == 0 || views[0].Body != "" {
		t.Fatalf("group tombstone missing %+v %v", views, err)
	}
	if restored.InsertGroupMessage(id, m, nil) {
		t.Fatal("restart lost replay protection")
	}
}

func TestLocalActionsFailedDiskWriteRollsBackAndSchemaMigrationKeepsBackup(t *testing.T) {
	dir := t.TempDir()
	original := []byte(`{"schemaVersion":2,"messages":{"peer":[{"id":"own","type":"text","body":"keep","from":"me","to":"peer","outgoing":true,"status":"DELIVERED","timestamp":1}]}}`)
	if err := os.WriteFile(filepath.Join(dir, "messengerdb.json"), original, 0600); err != nil {
		t.Fatal(err)
	}
	s := featureStore(t, dir)
	backup, err := os.ReadFile(s.DataFile + ".before-local-actions.bak")
	if err != nil || !bytes.Equal(original, backup) {
		t.Fatal("schema-2 migration backup changed old history")
	}
	id := strings.Repeat("b", 32)
	s.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: id}, Messages: []domain.GroupMessage{{ID: "g", Body: "preserve", Status: "DELIVERED"}}})
	path := s.PersistenceWriter.DataFile
	s.PersistenceWriter.DataFile = filepath.Join(dir, "missing", "db.json")
	defer func() { s.PersistenceWriter.DataFile = path }()
	if _, err = s.EditLocalMessage(domain.LocalEditRequest{PeerID: "peer", MessageID: "own", Body: "unsaved"}); err == nil {
		t.Fatal("failed edit reported success")
	}
	if s.LocalMessageHistory("peer")[0].LocalEdit != nil {
		t.Fatal("failed edit remained visible")
	}
	if err = s.DeleteLocalGroupMessage(id, "g"); err == nil {
		t.Fatal("failed deletion reported success")
	}
	views, err := s.LocalGroupHistory(id)
	if err != nil || len(views) != 1 || views[0].DeletedAt != 0 || views[0].Body != "preserve" {
		t.Fatal("failed deletion lost original group message")
	}
}

func TestLocalActionsRequireExistingLocalAPIAuthorization(t *testing.T) {
	s := featureStore(t, t.TempDir())
	s.InsertMemory("peer", &domain.MessagePayload{ID: "own", Body: "original", Type: "text", Outgoing: true, Status: "DELIVERED"})
	api := httpapi.New(&app.Service{Store: s}, strings.Repeat("a", 64))
	request := func(token string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8085/api/local-messages", strings.NewReader(`{"peerId":"peer","messageId":"own","body":"local"}`))
		if token != "" {
			req.Header.Set("Authorization", "Bearer "+token)
		}
		res := httptest.NewRecorder()
		api.ServeHTTP(res, req)
		return res
	}
	if res := request(""); res.Code != http.StatusUnauthorized {
		t.Fatal("missing token reached local edit")
	}
	res := request(strings.Repeat("a", 64))
	var edit domain.LocalMessageEdit
	if res.Code != http.StatusOK || json.Unmarshal(res.Body.Bytes(), &edit) != nil || edit.Revision != 1 {
		t.Fatalf("authorized edit failed %d %s", res.Code, res.Body.String())
	}
}
