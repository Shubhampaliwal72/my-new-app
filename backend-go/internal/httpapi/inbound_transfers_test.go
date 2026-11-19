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

func (f *inboundTransferFixture) InboundFileTransfers(conversation string) []domain.InboundFileTransfer {
	if conversation != "peer:1" {
		return []domain.InboundFileTransfer{}
	}
	return []domain.InboundFileTransfer{{ID: "opaque-id", ConversationID: conversation, FileName: "notes.txt", ReceivedBytes: 2, TotalBytes: 5}}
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
