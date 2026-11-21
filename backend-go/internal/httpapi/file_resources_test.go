package httpapi_test

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/httpapi"
	"github.com/yourname/messenger-backend/internal/storage"
)

type resourceSender struct {
	queued int
	meta   *domain.FileAttachment
}

func (*resourceSender) SendMessage(string, string, string, string) (*domain.MessagePayload, error) {
	return nil, errors.New("not used")
}
func (*resourceSender) SendMessageObserved(string, string, string, string, string, ...time.Time) (*domain.MessagePayload, error) {
	return nil, errors.New("not used")
}
func (s *resourceSender) SendAttachment(id, target string, meta domain.FileAttachment) (*domain.MessagePayload, error) {
	s.queued++
	s.meta = &meta
	return &domain.MessagePayload{ID: id, TargetPeerID: target, FileAttachment: &meta}, nil
}

func resourceHTTP(t *testing.T) (*storage.Store, *resourceSender, http.Handler) {
	t.Helper()
	store, err := storage.New(t.TempDir(), storage.Options{Debounce: time.Hour, FileSpace: func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 32*1024*1024, nil }})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { close(store.PersistenceWriter.StopCh); <-store.PersistenceWriter.DoneCh })
	sender := &resourceSender{}
	return store, sender, httpapi.Routes(&app.Service{Store: store, Sender: sender, AttachmentPolicy: store})
}
func folderBody(t *testing.T, names []string) (*bytes.Buffer, string) {
	t.Helper()
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	for _, name := range names {
		form.WriteField("path", name)
		part, _ := form.CreateFormFile("file", "file.txt")
		io.WriteString(part, "data")
	}
	form.Close()
	return body, form.FormDataContentType()
}
func noResourceTemps(t *testing.T, store *storage.Store) {
	t.Helper()
	for _, pattern := range []string{".transfer-*", ".incoming-*", ".metadata-*"} {
		paths, err := filepath.Glob(filepath.Join(filepath.Dir(store.DataFile), "attachments", pattern))
		if err != nil || len(paths) != 0 {
			t.Fatalf("temporary work retained: %v %v", paths, err)
		}
	}
}

func TestAttachmentInventoryEndpointIsReadOnlyAndMethodBound(t *testing.T) {
	store, _, _ := resourceHTTP(t)
	token := strings.Repeat("a", 64)
	handler := httpapi.New(&app.Service{Store: store}, token)
	request := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8085/api/storage/attachments", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("inventory endpoint bypassed local authentication: %d", response.Code)
	}
	request = httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8085/api/storage/attachments", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"files":0`) || !strings.Contains(response.Body.String(), `"reviewCandidates":0`) {
		t.Fatalf("unexpected inventory response %d: %s", response.Code, response.Body.String())
	}
	request = httptest.NewRequest(http.MethodDelete, "http://127.0.0.1:8085/api/storage/attachments", nil)
	request.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusMethodNotAllowed {
		t.Fatalf("unexpected non-GET response: %d", response.Code)
	}
}

func TestAttachmentPolicyRequiresLocalAuthAndValidatesLimit(t *testing.T) {
	store, _, _ := resourceHTTP(t)
	token := strings.Repeat("a", 64)
	handler := httpapi.New(&app.Service{Store: store, AttachmentPolicy: store}, token)
	request := httptest.NewRequest(http.MethodGet, "http://127.0.0.1:8085/api/storage/attachments/policy", nil)
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("policy endpoint bypassed local authentication: %d", response.Code)
	}
	request = httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8085/api/storage/attachments/policy", strings.NewReader(`{"maxFileBytes":1048576,"maxStorageBytes":4194304}`))
	request.Header.Set("Authorization", "Bearer "+token)
	request.Header.Set("Content-Type", "application/json")
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"maxFileBytes":1048576`) || !strings.Contains(response.Body.String(), `"maxStorageBytes":4194304`) {
		t.Fatalf("valid limit was not saved: %d %s", response.Code, response.Body.String())
	}
	request = httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8085/api/storage/attachments/policy", strings.NewReader(`{"maxFileBytes":9999999999999999}`))
	request.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusBadRequest || store.AttachmentPolicy() != 1048576 || func() bool { _, total := store.AttachmentLimits(); return total != 4194304 }() {
		t.Fatalf("invalid limit changed active policy: %d %s", response.Code, response.Body.String())
	}
	job, err := store.BeginFileJob("")
	if err != nil {
		t.Fatal(err)
	}
	request = httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8085/api/storage/attachments/policy", strings.NewReader(`{"maxFileBytes":2097152}`))
	request.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	job.Close()
	if response.Code != http.StatusConflict || store.AttachmentPolicy() != 1048576 {
		t.Fatalf("active-job conflict changed policy: %d %s", response.Code, response.Body.String())
	}
	// Older renderer requests update only the per-file value and preserve the total policy.
	request = httptest.NewRequest(http.MethodPut, "http://127.0.0.1:8085/api/storage/attachments/policy", strings.NewReader(`{"maxFileBytes":2097152}`))
	request.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	_, total := store.AttachmentLimits()
	if response.Code != http.StatusOK || total != 4194304 {
		t.Fatalf("legacy policy update dropped aggregate limit: %d %s", response.Code, response.Body.String())
	}
}

func TestFolderAuthoritativeBoundsAndCleanup(t *testing.T) {
	store, sender, handler := resourceHTTP(t)
	for _, scenario := range []string{"valid", "count", "depth", "duplicate", "traversal", "truncated", "wrong-part"} {
		t.Run(scenario, func(t *testing.T) {
			names := []string{"Root/a.txt"}
			expected := 400
			switch scenario {
			case "valid", "count":
				count := domain.FolderFileLimit
				if scenario == "count" {
					count++
					expected = 413
				} else {
					expected = 200
				}
				names = make([]string, count)
				for i := range names {
					names[i] = fmt.Sprintf("Root/f%d.txt", i)
				}
			case "depth":
				names = []string{strings.Repeat("d/", 32) + "f"}
				expected = 413
			case "duplicate":
				names = []string{"Root/a.txt", "Root/A.txt"}
			case "traversal":
				names = []string{"Root/../outside"}
			}
			body, content := folderBody(t, names)
			if scenario == "truncated" {
				data := body.Bytes()
				body = bytes.NewBuffer(data[:len(data)/2])
			}
			if scenario == "wrong-part" {
				body = &bytes.Buffer{}
				form := multipart.NewWriter(body)
				form.WriteField("unexpected", "data")
				form.Close()
				content = form.FormDataContentType()
			}
			before := sender.queued
			req := httptest.NewRequest("POST", "/api/files/folder?target=peer&id=folder&name=Root", body)
			req.Header.Set("Content-Type", content)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, req)
			if response.Code != expected {
				t.Fatalf("got %d expected %d: %s", response.Code, expected, response.Body.String())
			}
			if expected != 200 && sender.queued != before {
				t.Fatal("rejected folder queued a message")
			}
			noResourceTemps(t, store)
		})
	}
}

func TestFolderUploadPreservesEmptyDirectoriesInZip(t *testing.T) {
	store, sender, handler := resourceHTTP(t)
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	if err := form.WriteField("directory", "Root/empty/nested"); err != nil {
		t.Fatal(err)
	}
	if err := form.WriteField("path", "Root/readme.txt"); err != nil {
		t.Fatal(err)
	}
	part, err := form.CreateFormFile("file", "readme.txt")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = io.WriteString(part, "hello"); err != nil {
		t.Fatal(err)
	}
	if err = form.Close(); err != nil {
		t.Fatal(err)
	}
	request := httptest.NewRequest(http.MethodPost, "/api/files/folder?target=peer&id=empty-dir&name=Root", body)
	request.Header.Set("Content-Type", form.FormDataContentType())
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, request)
	if response.Code != http.StatusOK || sender.queued != 1 || sender.meta == nil {
		t.Fatalf("folder upload failed: %d %s", response.Code, response.Body.String())
	}
	_, file, err := store.OpenAttachment(sender.meta.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	archiveBytes, err := io.ReadAll(file)
	if err != nil {
		t.Fatal(err)
	}
	archive, err := zip.NewReader(bytes.NewReader(archiveBytes), int64(len(archiveBytes)))
	if err != nil {
		t.Fatal(err)
	}
	seen := map[string]bool{}
	for _, entry := range archive.File {
		seen[entry.Name] = entry.FileInfo().IsDir()
	}
	if !seen["Root/empty/nested/"] {
		t.Fatalf("empty directory or file missing from ZIP: %#v", seen)
	}
	if isDirectory, exists := seen["Root/readme.txt"]; !exists || isDirectory {
		t.Fatalf("file missing or marked as a directory in ZIP: %#v", seen)
	}
	noResourceTemps(t, store)
}
func TestHTTPDiskBusyCancellationAndMultipartRefusal(t *testing.T) {
	store, sender, handler := resourceHTTP(t)
	store.Options.FileSpace = func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve - 1, nil }
	for _, endpoint := range []string{"/api/files", "/api/files/folder"} {
		r := httptest.NewRecorder()
		handler.ServeHTTP(r, httptest.NewRequest("POST", endpoint, strings.NewReader("data")))
		if r.Code != 507 {
			t.Fatalf("disk refusal: %d", r.Code)
		}
	}
	store.Options.FileSpace = func(string) (string, uint64, error) { return "volume", domain.FileDiskReserve + 32*1024*1024, nil }
	var jobs []domain.FileJob
	for i := 0; i < 4; i++ {
		j, err := store.BeginFileJob("")
		if err != nil {
			t.Fatal(err)
		}
		jobs = append(jobs, j)
	}
	r := httptest.NewRecorder()
	handler.ServeHTTP(r, httptest.NewRequest("POST", "/api/files", strings.NewReader("data")))
	if r.Code != 429 || r.Header().Get("Retry-After") == "" {
		t.Fatalf("busy refusal %d", r.Code)
	}
	for _, j := range jobs {
		j.Close()
	}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	req := httptest.NewRequest("POST", "/api/files?target=peer&name=safe&id=cancel", strings.NewReader("data")).WithContext(ctx)
	r = httptest.NewRecorder()
	handler.ServeHTTP(r, req)
	if r.Code == 200 || sender.queued != 0 {
		t.Fatal("cancelled request queued work")
	}
	body := &bytes.Buffer{}
	form := multipart.NewWriter(body)
	for i := 0; i < 2; i++ {
		part, _ := form.CreateFormFile("file", "a.txt")
		io.WriteString(part, "data")
	}
	form.Close()
	req = httptest.NewRequest("POST", "/api/files?target=peer", body)
	req.Header.Set("Content-Type", form.FormDataContentType())
	r = httptest.NewRecorder()
	handler.ServeHTTP(r, req)
	if r.Code != 400 || sender.queued != 0 {
		t.Fatal("extra multipart file was silently spooled")
	}
	noResourceTemps(t, store)
	// Failure during an unknown-size ZIP write releases its job and owns only its temps.
	store.Options.FileIOFault = func(stage string) error {
		if stage == "write" {
			return errors.New("injected disk write failure")
		}
		return nil
	}
	body, content := folderBody(t, []string{"Root/a.txt"})
	req = httptest.NewRequest("POST", "/api/files/folder?target=peer", body)
	req.Header.Set("Content-Type", content)
	r = httptest.NewRecorder()
	handler.ServeHTTP(r, req)
	if r.Code == 200 || sender.queued != 0 {
		t.Fatal("failed folder was queued")
	}
	noResourceTemps(t, store)
	store.Options.FileIOFault = nil
	// No leaked admission after all failures.
	for i := 0; i < 4; i++ {
		j, err := store.BeginFileJob("")
		if err != nil {
			t.Fatal(err)
		}
		defer j.Close()
	}
}
func TestAttachmentEndpointsRequireTokenAndOrigin(t *testing.T) {
	token := strings.Repeat("a", 64)
	router := httpapi.New(&app.Service{}, token)
	for _, route := range []string{"/api/files", "/api/files/folder", "/api/files/" + strings.Repeat("a", 32) + "/send"} {
		for _, origin := range []string{"http://hostile.invalid", ""} {
			request := httptest.NewRequest("POST", "http://127.0.0.1"+route, strings.NewReader("data"))
			request.Header.Set("Origin", origin)
			if origin != "" {
				request.Header.Set("Authorization", "Bearer "+token)
			}
			response := httptest.NewRecorder()
			router.ServeHTTP(response, request)
			if response.Code != 401 && response.Code != 403 {
				t.Fatalf("unprotected route %s: %d", route, response.Code)
			}
		}
	}
}
func TestRawEmptyFileAndCancelledAfterRead(t *testing.T) {
	store, sender, handler := resourceHTTP(t)
	req := httptest.NewRequest("POST", "/api/files?target=peer&id=empty&name=empty.txt", bytes.NewReader(nil))
	req.ContentLength = 0
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != 200 || sender.queued != 1 {
		t.Fatalf("empty file failed %d %s", response.Code, response.Body.String())
	}
	// Cancellation at the last read is checked before enqueue as well.
	ctx, cancel := context.WithCancel(context.Background())
	req = httptest.NewRequest("POST", "/api/files?target=peer&id=cancel-last&name=last.txt", io.NopCloser(cancelReader{cancel})).WithContext(ctx)
	req.ContentLength = 4
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code == 200 || sender.queued != 1 {
		t.Fatal("last-byte cancellation queued a message")
	}
	noResourceTemps(t, store)
	entries, _ := os.ReadDir(filepath.Join(filepath.Dir(store.DataFile), "attachments"))
	if len(entries) == 0 {
		t.Fatal("valid earlier attachment removed")
	}
}

type cancelReader struct{ cancel context.CancelFunc }

func (r cancelReader) Read(p []byte) (int, error) { copy(p, "data"); r.cancel(); return 4, nil }
