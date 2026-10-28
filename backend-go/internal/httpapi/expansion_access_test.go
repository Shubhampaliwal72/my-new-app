package httpapi_test

import (
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/httpapi"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestExpansionEndpointsRemainProtectedByLocalToken(t *testing.T) {
	router := httpapi.New(&app.Service{}, strings.Repeat("a", 64))
	for _, item := range []struct{ method, path string }{{"DELETE", "/api/local-messages"}, {"POST", "/api/scheduled"}, {"GET", "/api/search"}, {"GET", "/api/files/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/thumbnail"}} {
		request := httptest.NewRequest(item.method, "http://127.0.0.1:8085"+item.path, nil)
		request.RemoteAddr = "127.0.0.1:1234"
		request.Header.Set("Origin", "http://localhost:3000")
		response := httptest.NewRecorder()
		router.ServeHTTP(response, request)
		if response.Code < 400 || response.Code >= 500 {
			t.Fatalf("unprotected %s: %d", item.path, response.Code)
		}
	}
}
