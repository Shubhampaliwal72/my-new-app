package storage_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/storage"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"
)

type featurePublisher struct{}

func (featurePublisher) BroadcastTopic(string, interface{}) {}
func stopFeatureStore(s *storage.Store) {
	select {
	case <-s.PersistenceWriter.DoneCh:
		return
	default:
		close(s.PersistenceWriter.StopCh)
		<-s.PersistenceWriter.DoneCh
	}
}
func featureStore(t *testing.T, dir string) *storage.Store {
	t.Helper()
	s, err := storage.New(dir, storage.Options{Debounce: time.Hour, Publisher: featurePublisher{}, InitialTCPPort: 9001})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { stopFeatureStore(s) })
	return s
}
func TestExpansionSearchUnicodeFiltersDeletionAndGroupScope(t *testing.T) {
	s := featureStore(t, t.TempDir())
	s.InsertMemory("192.0.2.2:8889", &domain.MessagePayload{ID: "one", Body: "CAF\u00c9 \u4f60\u597d project", From: "Alice", To: "me", Type: "text", Timestamp: 100, Outgoing: false})
	s.InsertMemory("192.0.2.3:8889", &domain.MessagePayload{ID: "two", Body: "project image", From: "Bob", To: "me", Type: "FILE", Timestamp: 200, FileAttachment: &domain.FileAttachment{ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Name: "project.png", Type: "image/png"}})
	s.PutGroupRecord(domain.GroupRecord{Group: domain.Group{ID: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", Name: "Team"}, SelfID: "me", Messages: []domain.GroupMessage{{ID: "group-one", GroupID: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", Body: "project group", SenderName: "Alice", Timestamp: 300}}})
	for _, q := range []domain.SearchQuery{{Text: "caf\u00e9"}, {Text: "\u4f60\u597d"}, {Text: "project", Sender: "Bob", Kind: "image"}, {Text: "project", After: 250}, {Text: "project", Conversation: "192.0.2.2:8889"}} {
		result, err := s.Search(q)
		if err != nil || result.Total != 1 {
			t.Fatalf("query %+v: %+v %v", q, result, err)
		}
	}
	result, _ := s.Search(domain.SearchQuery{Text: "project", Limit: 1, Offset: 1})
	if result.Total != 3 || len(result.Results) != 1 || result.Results[0].Message.ID != "two" {
		t.Fatalf("paging %+v", result)
	}
	s.DeleteMessage("192.0.2.2:8889", "one")
	result, _ = s.Search(domain.SearchQuery{Text: "caf\u00e9"})
	if result.Total != 0 {
		t.Fatal("deleted text survived index refresh")
	}
	if _, err := s.Search(domain.SearchQuery{Kind: "executable"}); err == nil {
		t.Fatal("invalid filter accepted")
	}
}
func TestExpansionRasterValidationAndSafePaths(t *testing.T) {
	s := featureStore(t, t.TempDir())
	var encoded bytes.Buffer
	_ = png.Encode(&encoded, image.NewRGBA(image.Rect(0, 0, 2000, 1000)))
	meta := domain.FileAttachment{ID: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Name: "photo.png", Type: "image/png", Size: int64(encoded.Len())}
	if _, err := s.SaveAttachment(meta, bytes.NewReader(encoded.Bytes())); err != nil {
		t.Fatal(err)
	}
	data, err := s.Thumbnail(meta.ID)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := png.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width != 640 || cfg.Height != 320 {
		t.Fatalf("thumbnail %+v %v", cfg, err)
	}
	svg := []byte("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>")
	meta.ID = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
	meta.Name = "unsafe.svg"
	meta.Size = int64(len(svg))
	_, _ = s.SaveAttachment(meta, bytes.NewReader(svg))
	if _, err = s.Thumbnail(meta.ID); err == nil {
		t.Fatal("active content was accepted")
	}
	if _, err = s.Thumbnail("../messengerdb.json"); err == nil {
		t.Fatal("unsafe path accepted")
	}
	huge := []byte("GIF89a\xff\xff\xff\xff\x00\x00\x00")
	meta.ID = "cccccccccccccccccccccccccccccccc"
	meta.Name = "huge.gif"
	meta.Size = int64(len(huge))
	_, _ = s.SaveAttachment(meta, bytes.NewReader(huge))
	if _, err = s.Thumbnail(meta.ID); err == nil {
		t.Fatal("oversized image dimensions accepted")
	}
}

type scheduleSender struct {
	s     *storage.Store
	calls int
}

func (sender *scheduleSender) SendMessage(id, target, body, kind string) (*domain.MessagePayload, error) {
	sender.calls++
	message := &domain.MessagePayload{ID: id, To: target, Body: body, Type: kind, Timestamp: time.Now().UnixMilli(), Outgoing: true, Status: "SENDING"}
	sender.s.InsertMemory(target, message)
	return message, nil
}
func (sender *scheduleSender) SendMessageObserved(id, target, body, kind, diagnostic string, at ...time.Time) (*domain.MessagePayload, error) {
	return sender.SendMessage(id, target, body, kind)
}
func TestExpansionSchedulesSurviveRestartDeferOfflineAndDeduplicate(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	peer := &domain.Peer{ID: "192.0.2.2:9002", IPAddress: "192.0.2.2", TCPPort: 9002, Status: "OFFLINE"}
	s.UpsertPeer(peer)
	sender := &scheduleSender{s: s}
	service := &app.Service{Store: s, Sender: sender}
	due := time.Now().Add(time.Minute)
	job, err := service.SaveSchedule(domain.ScheduledMessage{Target: peer.ID, Body: "later", DueAt: due.UnixMilli(), Timezone: "Asia/Calcutta"})
	if err != nil {
		t.Fatal(err)
	}
	service.ScheduleTick(due.Add(time.Second))
	if sender.calls != 0 || s.ListScheduled()[0].Status != "pending" {
		t.Fatal("offline job was sent")
	}
	peer.Status = "ONLINE"
	s.UpsertPeer(peer)
	service.ScheduleTick(due.Add(2 * time.Second))
	service.ScheduleTick(due.Add(3 * time.Hour))
	if sender.calls != 1 {
		t.Fatalf("sent %d times", sender.calls)
	}
	stopFeatureStore(s)
	restored := featureStore(t, dir)
	if len(restored.ListScheduled()) != 1 || restored.ListScheduled()[0].Status != "queued" || len(restored.GetMessages(peer.ID)) != 1 || restored.GetMessages(peer.ID)[0].ID != job.ID {
		t.Fatal("job/message did not survive restart")
	}
	service = &app.Service{Store: restored, Sender: &scheduleSender{s: restored}}
	cancelJob, err := service.SaveSchedule(domain.ScheduledMessage{Target: peer.ID, Body: "cancel me", DueAt: time.Now().Add(time.Hour).UnixMilli(), Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	if err = service.CancelSchedule(cancelJob.ID); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(context.Background())
	done := service.RunSchedules(ctx)
	cancel()
	select {
	case <-done:
	case <-time.After(time.Second):
		t.Fatal("scheduler did not join")
	}
}
func TestExpansionFailedScheduleSaveRollsBackAndMigrationKeepsHistory(t *testing.T) {
	dir := t.TempDir()
	original := []byte(`{"profile":{"displayName":"Existing"},"messages":{"peer":[{"id":"old","type":"text","body":"keep","from":"peer","to":"me","timestamp":1,"outgoing":false}]}}`)
	if err := os.WriteFile(filepath.Join(dir, "messengerdb.json"), original, 0600); err != nil {
		t.Fatal(err)
	}
	s := featureStore(t, dir)
	backup, err := os.ReadFile(s.DataFile + ".before-feature-expansion.bak")
	if err != nil || !bytes.Equal(backup, original) || len(s.GetMessages("peer")) != 1 {
		t.Fatal("migration lost old data or backup")
	}
	oldPath := s.PersistenceWriter.DataFile
	s.PersistenceWriter.DataFile = filepath.Join(dir, "missing", "db.json")
	err = s.PutScheduled(domain.ScheduledMessage{ID: "bad", DueAt: time.Now().UnixMilli(), Body: "never accepted", Status: "pending"})
	s.PersistenceWriter.DataFile = oldPath
	if err == nil || len(s.ListScheduled()) != 0 {
		t.Fatal("failed save consumed a job")
	}
	if err = s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	data, _ := os.ReadFile(s.DataFile)
	var dump map[string]interface{}
	_ = json.Unmarshal(data, &dump)
	if dump["schemaVersion"] != float64(9) {
		t.Fatal("missing migration version")
	}
}

func TestExpansionLocalDeleteSurvivesRestartAndRejectsReplay(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	message := &domain.MessagePayload{ID: "deleted", Body: "private text", Type: "text", From: "peer", To: "me", Timestamp: 1}
	s.InsertMemory("192.0.2.2:8889", message)
	s.DeleteMessage("192.0.2.2:8889", message.ID)
	if err := s.PersistenceWriter.FlushAtomic(); err != nil {
		t.Fatal(err)
	}
	stopFeatureStore(s)
	restored := featureStore(t, dir)
	if restored.InsertMemory("192.0.2.2:8889", message) {
		t.Fatal("duplicate restored deleted content")
	}
	history := restored.LocalHistory("192.0.2.2:8889")
	if len(history) != 1 || history[0].DeletedAt == 0 || history[0].Body != "" {
		t.Fatal("local tombstone was lost")
	}
}

func TestExpansionScheduleClientIDRetryDoesNotDuplicate(t *testing.T) {
	s := featureStore(t, t.TempDir())
	peer := &domain.Peer{ID: "192.0.2.2:9002", IPAddress: "192.0.2.2", TCPPort: 9002, Status: "ONLINE"}
	s.UpsertPeer(peer)
	service := &app.Service{Store: s}
	job := domain.ScheduledMessage{ID: "scheduled-aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", Target: peer.ID, Body: "one accepted job", DueAt: time.Now().Add(time.Hour).UnixMilli(), Timezone: "UTC"}
	for i := 0; i < 2; i++ {
		saved, err := service.SaveSchedule(job)
		if err != nil || saved.ID != job.ID {
			t.Fatalf("save %+v %v", saved, err)
		}
	}
	if len(s.ListScheduled()) != 1 {
		t.Fatal("retried request created duplicate jobs")
	}
	if err := s.RemoveScheduled(job.ID); err == nil {
		t.Fatal("pending job removed without cancellation")
	}
	if err := service.CancelSchedule(job.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveScheduled(job.ID); err != nil || len(s.ListScheduled()) != 0 {
		t.Fatal("completed job could not be removed")
	}
}
func TestExpansionSearchTenThousandRows(t *testing.T) {
	s := featureStore(t, t.TempDir())
	rows := make([]*domain.MessagePayload, 10000)
	for i := range rows {
		body := "ordinary history"
		if i == 7890 {
			body = "needle \u4f60\u597d"
		}
		rows[i] = &domain.MessagePayload{ID: fmt.Sprint(i), Type: "text", Body: body, From: "Peer", To: "me", Timestamp: int64(i + 1)}
	}
	s.Mu.Lock()
	s.Messages["192.0.2.2:8889"] = rows
	s.Mu.Unlock()
	result, err := s.Search(domain.SearchQuery{Text: "NEEDLE", Limit: 50})
	if err != nil || result.Total != 1 || result.Results[0].Message.ID != "7890" {
		t.Fatalf("large search %+v %v", result, err)
	}
	t.Log("10,000 synthetic history rows; correctness test, not a physical-PC latency guarantee")
}

func TestExpansionPendingScheduleRestartsBeforeDelivery(t *testing.T) {
	dir := t.TempDir()
	s := featureStore(t, dir)
	peer := &domain.Peer{ID: "192.0.2.2:9002", IPAddress: "192.0.2.2", TCPPort: 9002, Status: "ONLINE"}
	s.UpsertPeer(peer)
	service := &app.Service{Store: s}
	due := time.Now().Add(time.Hour)
	job, err := service.SaveSchedule(domain.ScheduledMessage{Target: peer.ID, Body: "survive before sending", DueAt: due.UnixMilli(), Timezone: "UTC"})
	if err != nil {
		t.Fatal(err)
	}
	stopFeatureStore(s)
	restored := featureStore(t, dir)
	if len(restored.ListScheduled()) != 1 || restored.ListScheduled()[0].Status != "pending" {
		t.Fatal("pending job did not reload")
	}
	sender := &scheduleSender{s: restored}
	service = &app.Service{Store: restored, Sender: sender}
	service.ScheduleTick(due.Add(time.Second))
	service.ScheduleTick(due.Add(time.Hour))
	if sender.calls != 1 || restored.GetMessages(peer.ID)[0].ID != job.ID {
		t.Fatal("recovered job did not send exactly once")
	}
}
