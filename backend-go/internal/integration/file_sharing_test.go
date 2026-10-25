package integration

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"mime/multipart"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func waitForFileMessage(t *testing.T, store *Store, peer, id, status string) *MessagePayload {
	t.Helper()
	until := time.Now().Add(4 * time.Second)
	for time.Now().Before(until) {
		for _, m := range store.GetMessages(peer) {
			if m.ID == id && (status == "" || m.Status == status) {
				return m
			}
		}
		time.Sleep(time.Millisecond)
	}
	t.Fatalf("message %s never reached %s", id, status)
	return nil
}
func TestFilesTransferAndDownloadInBothDirections(t *testing.T) {
	a, ta, ua, ha, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, ub, hb, _ := setupTestInstance(t)
	defer tb.Stop()
	a.UpsertPeer(b.GetSelfPeer())
	b.UpsertPeer(a.GetSelfPeer())
	handlers := []struct {
		sender, receiver *Store
		tcp              *TCPMessaging
		udp              *UDPDiscovery
		hub              *WSHub
	}{{a, b, ta, ua, ha}, {b, a, tb, ub, hb}}
	content := append([]byte{0, 1, 2, 255}, bytes.Repeat([]byte("line\n👋\x00"), 16000)...)
	for direction, h := range handlers {
		id := fmt.Sprintf("file-%d", direction)
		target := h.receiver.GetSelfPeer().ID
		source := h.sender.GetSelfPeer().ID
		var body bytes.Buffer
		writer := multipart.NewWriter(&body)
		part, err := writer.CreateFormFile("file", "report.bin")
		if err != nil {
			t.Fatal(err)
		}
		part.Write(content)
		writer.Close()
		request := httptest.NewRequest("POST", "/api/files?target="+url.QueryEscape(target)+"&id="+id, &body)
		request.Header.Set("Content-Type", writer.FormDataContentType())
		response := httptest.NewRecorder()
		newHTTPHandler(h.tcp.Cfg, h.sender, h.udp, h.tcp, h.hub).ServeHTTP(response, request)
		if response.Code != 200 {
			t.Fatalf("upload: %d %s", response.Code, response.Body.String())
		}
		var accepted MessagePayload
		if err = json.Unmarshal(response.Body.Bytes(), &accepted); err != nil {
			t.Fatal(err)
		}
		if accepted.FileAttachment == nil {
			t.Fatal("no attachment metadata")
		}
		delivered := waitForFileMessage(t, h.sender, target, id, "DELIVERED")
		received := waitForFileMessage(t, h.receiver, source, id, "")
		if received.Outgoing || received.Type != "FILE" || received.FileAttachment == nil {
			t.Fatalf("wrong received file: %+v", received)
		}
		_, file, err := h.receiver.OpenAttachment(delivered.FileAttachment.ID)
		if err != nil {
			t.Fatal(err)
		}
		data, _ := io.ReadAll(file)
		file.Close()
		if !bytes.Equal(data, content) {
			t.Fatal("binary bytes changed in transit")
		}
		download := httptest.NewRecorder()
		receiverHandler := newHTTPHandler(h.tcp.Cfg, h.receiver, h.udp, h.tcp, h.hub)
		receiverHandler.ServeHTTP(download, httptest.NewRequest("GET", "/api/files/"+accepted.FileAttachment.ID, nil))
		if download.Code != 200 || !bytes.Equal(download.Body.Bytes(), content) || !strings.Contains(download.Header().Get("Content-Disposition"), "attachment") {
			t.Fatal("file cannot be downloaded safely")
		}
	}
}
func TestFileChecksumSizeAndPathValidation(t *testing.T) {
	store := newStore(t.TempDir(), newWSHub())
	defer stopTestPersistence(store.PersistenceWriter)
	payload := []byte("binary\x00file")
	sum := sha256.Sum256(payload)
	meta := domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "../../report.bin", Type: "application/octet-stream", Size: int64(len(payload)), SHA256: hex.EncodeToString(sum[:])}
	saved, err := store.SaveAttachment(meta, bytes.NewReader(payload))
	if err != nil || saved.Name != "report.bin" {
		t.Fatalf("filename was not confined: %+v %v", saved, err)
	}
	if _, file, err := store.OpenAttachment("../../outside"); err == nil {
		file.Close()
		t.Fatal("path traversal accepted")
	}
	meta.ID = strings.Repeat("b", 32)
	meta.SHA256 = strings.Repeat("0", 64)
	if _, err = store.SaveAttachment(meta, bytes.NewReader(payload)); err == nil {
		t.Fatal("invalid checksum accepted")
	}
	if _, file, err := store.OpenAttachment(meta.ID); err == nil {
		file.Close()
		t.Fatal("corrupt file became downloadable")
	}
	meta.Size = domain.MaxAttachmentSize + 1
	if _, err = store.SaveAttachment(meta, bytes.NewReader(payload)); err == nil {
		t.Fatal("oversize file accepted")
	}
	meta.Size = 20
	meta.SHA256 = ""
	if _, err = store.SaveAttachment(meta, bytes.NewReader(payload)); err == nil {
		t.Fatal("truncated file accepted")
	}
}
