package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
)

type inboundTransferFixture struct{ cancelledID, cancelledConversation string }
type resumableTransferFixture struct {
	action, id, conversation, discarded, fromBeginning string
	budget                                             int64
}

func (f *resumableTransferFixture) ResumableTransferViews(conversation string) []domain.TransferView {
	return []domain.TransferView{{ID: "transfer-id", MessageID: "message-id", ConversationID: conversation, Direction: "receive", State: "interrupted", FileName: "resume.bin", TotalBytes: 10, ConfirmedBytes: 4}}
}
func (f *resumableTransferFixture) ControlTransfer(id, conversation, action string) error {
	f.id, f.conversation, f.action = id, conversation, action
	return nil
}
func (f *resumableTransferFixture) SendTransferFromBeginning(id, conversation string) error {
	f.fromBeginning = id + "@" + conversation
	return nil
}
func (f *resumableTransferFixture) TransferBudget() int64 {
	if f.budget == 0 {
		return domain.TransferDefaultBudget
	}
	return f.budget
}
func (f *resumableTransferFixture) SetTransferBudget(value int64) error { f.budget = value; return nil }
func (f *resumableTransferFixture) DiscardTransfer(id, conversation string) error {
	f.discarded = id + "@" + conversation
	return nil
}

func (f *inboundTransferFixture) InboundFileTransfers(conversation string) []domain.InboundFileTransfer {
	if conversation != "peer:1" {
		return []domain.InboundFileTransfer{}
	}
	return []domain.InboundFileTransfer{{ID: "opaque-id", ConversationID: conversation, FileName: "notes.txt", ReceivedBytes: 2, TotalBytes: 5}}
}

func TestResumableTransferAPIRequiresLocalAuthorizationAndExactScope(t *testing.T) {
	fixture := &resumableTransferFixture{}
	const token = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	handler := New(&app.Service{ResumableFiles: fixture}, token)
	req := httptest.NewRequest(http.MethodGet, "/api/files/resumable?conversation=peer%3A1", nil)
	req.Host = "127.0.0.1:8085"
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated status %d", response.Code)
	}
	req = httptest.NewRequest(http.MethodPost, "/api/files/resumable/transfer-id?conversation=peer%3A1", strings.NewReader(`{"action":"pause"}`))
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusOK || fixture.id != "transfer-id" || fixture.conversation != "peer:1" || fixture.action != "pause" {
		t.Fatalf("control response=%d fixture=%+v body=%s", response.Code, fixture, response.Body.String())
	}
	req = httptest.NewRequest(http.MethodPost, "/api/files/resumable/transfer-id?conversation=peer%3A1", strings.NewReader(`{"action":"pause","other":true}`))
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusBadRequest {
		t.Fatalf("unknown control field status %d", response.Code)
	}
	req = httptest.NewRequest(http.MethodPost, "/api/files/resumable/transfer-id?conversation=peer%3A1", strings.NewReader(`{"action":"send-from-beginning"}`))
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusOK || fixture.fromBeginning != "transfer-id@peer:1" || !strings.Contains(response.Body.String(), "queued-from-beginning") {
		t.Fatalf("whole-file choice response=%d fixture=%+v body=%s", response.Code, fixture, response.Body.String())
	}
	req = httptest.NewRequest(http.MethodGet, "/api/files/resumable/settings", nil)
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusOK || !strings.Contains(response.Body.String(), `"budgetBytes":8589934592`) {
		t.Fatalf("budget response=%d %s", response.Code, response.Body.String())
	}
	req = httptest.NewRequest(http.MethodPut, "/api/files/resumable/settings", strings.NewReader(`{"budgetBytes":4294967296}`))
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusOK || fixture.budget != 4294967296 {
		t.Fatalf("budget update=%d fixture=%+v body=%s", response.Code, fixture, response.Body.String())
	}
	req = httptest.NewRequest(http.MethodDelete, "/api/files/resumable/transfer-id?conversation=peer%3A1", nil)
	req.Host = "127.0.0.1:8085"
	req.Header.Set("Authorization", "Bearer "+token)
	response = httptest.NewRecorder()
	handler.ServeHTTP(response, req)
	if response.Code != http.StatusNoContent || fixture.discarded != "transfer-id@peer:1" {
		t.Fatalf("discard response=%d fixture=%+v body=%s", response.Code, fixture, response.Body.String())
	}
}
func (f *inboundTransferFixture) CancelInboundFileTransfer(id, conversation string) bool {
	if id != "opaque-id" || conversation != "peer:1" {
		return false
	}
	f.cancelledID, f.cancelledConversation = id, conversation
	return true
}

func TestInboundTransferEndpointsAreConversationScopedAndAuthenticated(t *testing.T) {
	fixture := &inboundTransferFixture{}
	const token = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
	handler := New(&app.Service{InboundFiles: fixture}, token)
	request := httptest.NewRequest(http.MethodGet, "/api/files/transfers?conversation=peer%3A1", nil)
	request.Host = "127.0.0.1:8085"
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusUnauthorized {
		t.Fatalf("unauthenticated GET status = %d", recorder.Code)
	}

	request = httptest.NewRequest(http.MethodGet, "/api/files/transfers?conversation=peer%3A1", nil)
	request.Host = "127.0.0.1:8085"
	request.Header.Set("Authorization", "Bearer "+token)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusOK || !strings.Contains(recorder.Body.String(), `"receivedBytes":2`) {
		t.Fatalf("progress response = %d %s", recorder.Code, recorder.Body.String())
	}

	request = httptest.NewRequest(http.MethodDelete, "/api/files/transfers/opaque-id?conversation=other", nil)
	request.Host = "127.0.0.1:8085"
	request.Header.Set("Authorization", "Bearer "+token)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNotFound || fixture.cancelledID != "" {
		t.Fatalf("cross-conversation cancel = %d, fixture=%+v", recorder.Code, fixture)
	}

	request = httptest.NewRequest(http.MethodDelete, "/api/files/transfers/opaque-id?conversation=peer%3A1", nil)
	request.Host = "127.0.0.1:8085"
	request.Header.Set("Authorization", "Bearer "+token)
	recorder = httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	if recorder.Code != http.StatusNoContent || fixture.cancelledID != "opaque-id" {
		t.Fatalf("cancel response = %d, fixture=%+v", recorder.Code, fixture)
	}
}
