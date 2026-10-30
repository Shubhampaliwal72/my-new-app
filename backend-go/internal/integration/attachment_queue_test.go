package integration

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"mime/multipart"
	"net/http/httptest"
	"net/url"
	"testing"
)

type zeroFile struct{}

func (zeroFile) Read(data []byte) (int, error) {
	for i := range data {
		data[i] = 0
	}
	return len(data), nil
}

func TestRawFileLargerThanOldLimitStreamsToReceiver(t *testing.T) {
	a, ta, ua, ha, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, _, _, _ := setupTestInstance(t)
	defer tb.Stop()
	a.UpsertPeer(b.GetSelfPeer())
	b.UpsertPeer(a.GetSelfPeer())
	const size int64 = 26 * 1024 * 1024
	request := httptest.NewRequest("POST", "/api/files?target="+url.QueryEscape(b.GetSelfPeer().ID)+"&id=large-raw&name=large.bin", io.LimitReader(zeroFile{}, size))
	request.ContentLength = size
	request.Header.Set("Content-Type", "application/octet-stream")
	response := httptest.NewRecorder()
	newHTTPHandler(ta.Cfg, a, ua, ta, ha).ServeHTTP(response, request)
	if response.Code != 200 {
		t.Fatalf("raw upload: %d %s", response.Code, response.Body.String())
	}
	message := waitForFileMessage(t, a, b.GetSelfPeer().ID, "large-raw", "DELIVERED")
	meta, file, err := b.OpenAttachment(message.FileAttachment.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	n, err := io.Copy(io.Discard, file)
	if err != nil || n != size || meta.Size != size {
		t.Fatalf("large file changed: %d %v", n, err)
	}
}

func TestFolderZIPFansOutToGroupWithoutDirectChatDuplicates(t *testing.T) {
	a, ta, ua, ha, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, _, _, _ := setupTestInstance(t)
	defer tb.Stop()
	c, tc, _, _, _ := setupTestInstance(t)
	defer tc.Stop()
	for _, store := range []*Store{a, b, c} {
		for _, peer := range []*Store{a, b, c} {
			if store != peer {
				store.UpsertPeer(peer.GetSelfPeer())
			}
		}
	}
	group, err := ta.CreateGroup(domain.CreateGroupRequest{Name: "Files", Members: []string{b.GetSelfPeer().ID, c.GetSelfPeer().ID}})
	if err != nil {
		t.Fatal(err)
	}
	for _, store := range []*Store{b, c} {
		awaitGroup(t, store, group.ID, func(g domain.GroupRecord) bool { return len(g.Group.Members) == 3 })
	}
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for _, name := range []string{"Project/readme.txt", "Project/nested/notes.txt"} {
		_ = form.WriteField("path", name)
		part, _ := form.CreateFormFile("file", "notes.txt")
		_, _ = io.WriteString(part, name)
	}
	_ = form.Close()
	request := httptest.NewRequest("POST", "/api/files/folder?target=group:"+group.ID+"&id=group-folder&name=Project", &body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	newHTTPHandler(ta.Cfg, a, ua, ta, ha).ServeHTTP(response, request)
	if response.Code != 200 {
		t.Fatalf("folder upload: %d %s", response.Code, response.Body.String())
	}
	var accepted MessagePayload
	if err = json.Unmarshal(response.Body.Bytes(), &accepted); err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, a, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 1 && g.Messages[0].Status == "DELIVERED" })
	for _, store := range []*Store{b, c} {
		record := awaitGroup(t, store, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 1 })
		if record.Messages[0].FileAttachment == nil {
			t.Fatal("group file missing")
		}
		meta, file, err := store.OpenAttachment(accepted.FileAttachment.ID)
		if err != nil {
			t.Fatal(err)
		}
		data, err := io.ReadAll(file)
		file.Close()
		if err != nil {
			t.Fatal(err)
		}
		archive, err := zip.NewReader(bytes.NewReader(data), meta.Size)
		if err != nil || len(archive.File) != 2 {
			t.Fatalf("bad ZIP: %v", err)
		}
		for _, entry := range archive.File {
			reader, err := entry.Open()
			if err != nil {
				t.Fatal(err)
			}
			text, _ := io.ReadAll(reader)
			reader.Close()
			if string(text) != entry.Name {
				t.Fatal("folder bytes changed")
			}
		}
		if len(store.GetMessages(a.GetSelfPeer().ID)) != 0 {
			t.Fatal("group file leaked into direct history")
		}
	}
	record, _ := a.GetGroupRecord(group.ID)
	for _, envelope := range record.Outbox {
		if envelope.FileAttachment == nil {
			continue
		}
		wire := *envelope
		copy := *wire.GroupEnvelope
		wire.GroupEnvelope = &copy
		copy.ActorID = "127.0.0.1:1"
		if err := tb.ValidateGroupAttachment(wire, "127.0.0.1"); err == nil {
			t.Fatal("outsider file offer accepted")
		}
		break
	}
	search, err := b.Search(domain.SearchQuery{Text: "Project", Kind: "file"})
	if err != nil || search.Total != 1 {
		t.Fatal(fmt.Sprint("group attachment not searchable: ", search, err))
	}
}
