package httpapi

import (
	"crypto/subtle"
	"net"
	"net/http"
	"strings"
)

// LocalAccess authenticates local application clients, not LAN peers.
// The token is supplied by Electron at launch and never included in URLs or logs.
func LocalAccess(next http.Handler, token string) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		host := r.Host
		if value, _, err := net.SplitHostPort(host); err == nil {
			host = value
		}
		if host != "127.0.0.1" && host != "localhost" && host != "::1" {
			http.Error(w, "Local application host required", http.StatusForbidden)
			return
		}
		origin := r.Header.Get("Origin")
		allowed := origin == "" || origin == "null" || origin == "file://" || origin == "http://localhost:3000" || origin == "http://127.0.0.1:3000"
		if !allowed {
			http.Error(w, "Origin not allowed", http.StatusForbidden)
			return
		}
		w.Header().Add("Vary", "Origin")
		if origin != "" {
			w.Header().Set("Access-Control-Allow-Origin", origin)
		}
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, PATCH, OPTIONS, HEAD")
		w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type, Pragma, Cache-Control, X-Requested-With, Accept")
		// A preflight grants no data or state access. Its actual request still needs the token.
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		provided := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
		if !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ") || len(token) != 64 || subtle.ConstantTimeCompare([]byte(token), []byte(provided)) != 1 {
			http.Error(w, "Application authorization required", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
