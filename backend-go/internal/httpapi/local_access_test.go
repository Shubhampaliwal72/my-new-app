package httpapi

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLocalAccessGuardsEveryRouteAndUpgrade(t *testing.T) {
	token := strings.Repeat("a", 64)
	for _, route := range []string{"/api/health", "/api/messages", "/api/files", "/api/groups", "/ws", "/ws-messenger"} {
		for _, test := range []struct {
			origin, auth, host string
			want               int
		}{
			{"", "", "127.0.0.1:8085", 401},
			{"null", "Bearer wrong", "127.0.0.1:8085", 401},
			{"null", token, "127.0.0.1:8085", 401},
			{"https://evil.invalid", "Bearer " + token, "127.0.0.1:8085", 403},
			{"http://localhost:3000.evil.invalid", "Bearer " + token, "localhost:8085", 403},
			{"", "Bearer " + token, "evil.invalid:8085", 403},
			{"", "Bearer " + token, "127.0.0.1:8085", 200},
			{"null", "Bearer " + token, "127.0.0.1:8085", 200},
			{"file://", "Bearer " + token, "localhost:8085", 200},
			{"http://localhost:3000", "Bearer " + token, "127.0.0.1:8085", 200},
		} {
			t.Run(route+test.origin+test.host, func(t *testing.T) {
				called := false
				h := LocalAccess(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { called = true; w.WriteHeader(200) }), token)
				r := httptest.NewRequest("GET", "http://127.0.0.1:8085"+route, nil)
				r.Host = test.host
				r.Header.Set("Origin", test.origin)
				r.Header.Set("Authorization", test.auth)
				if strings.HasPrefix(route, "/ws") {
					r.Header.Set("Upgrade", "websocket")
				}
				w := httptest.NewRecorder()
				h.ServeHTTP(w, r)
				if w.Code != test.want || called != (test.want == 200) {
					t.Fatalf("status=%d handlerCalled=%v", w.Code, called)
				}
			})
		}
	}
}

func TestPreflightDoesNotAuthorizeActualRequest(t *testing.T) {
	called := false
	h := LocalAccess(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { called = true }), strings.Repeat("a", 64))
	r := httptest.NewRequest("OPTIONS", "http://127.0.0.1:8085/api/files", nil)
	r.Header.Set("Origin", "null")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 204 || called || w.Header().Get("Access-Control-Allow-Origin") != "null" {
		t.Fatal("invalid preflight")
	}
	r.Method = "POST"
	w = httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 401 || called {
		t.Fatal("preflight bypassed authentication")
	}
}

func TestNewLaunchInvalidatesOldCredential(t *testing.T) {
	h := LocalAccess(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { t.Fatal("old token accepted") }), strings.Repeat("b", 64))
	r := httptest.NewRequest("GET", "http://127.0.0.1:8085/api/history", nil)
	r.Header.Set("Authorization", "Bearer "+strings.Repeat("a", 64))
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Code != 401 {
		t.Fatal(w.Code)
	}
}
