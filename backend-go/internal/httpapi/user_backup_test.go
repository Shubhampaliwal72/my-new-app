package httpapi

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
)

type backupFixture struct {
	restored []byte
	password string
}

func (f *backupFixture) ExportUserBackup(password string) ([]byte, error) {
	f.password = password
	return []byte("encrypted-fixture"), nil
}
func (f *backupFixture) RestoreUserBackup(data []byte, password string) (domain.UserBackupRestoreResult, error) {
	f.restored = append([]byte(nil), data...)
	f.password = password
	return domain.UserBackupRestoreResult{Messages: 3, Changed: true}, nil
}

func TestUserBackupAPIExportAndRestore(t *testing.T) {
	f := &backupFixture{}
	token := strings.Repeat("a", 64)
	handler := New(&app.Service{UserBackups: f}, token)
	request := func(body string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/user-backup", strings.NewReader(body))
		r.Host = "127.0.0.1"
		r.Header.Set("Authorization", "Bearer "+token)
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, r)
		return w
	}
	w := request(`{"action":"export","password":"long-enough-test-password"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("export status %d: %s", w.Code, w.Body.String())
	}
	var exported struct {
		Archive string `json:"archive"`
		Format  string `json:"format"`
	}
	if json.Unmarshal(w.Body.Bytes(), &exported) != nil || exported.Format != "lymora-backup-v1" {
		t.Fatal("invalid export response")
	}
	decoded, _ := base64.StdEncoding.DecodeString(exported.Archive)
	if !bytes.Equal(decoded, []byte("encrypted-fixture")) {
		t.Fatal("wrong archive returned")
	}
	w = request(`{"action":"restore","password":"long-enough-test-password","archive":"` + base64.StdEncoding.EncodeToString([]byte("cipher")) + `"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("restore status %d: %s", w.Code, w.Body.String())
	}
	if string(f.restored) != "cipher" || f.password != "long-enough-test-password" {
		t.Fatal("restore did not receive scoped encrypted archive and password")
	}
	w = request(`{"action":"export","password":"short"}`)
	if w.Code != http.StatusBadRequest {
		t.Fatalf("weak password status %d", w.Code)
	}
}
