package httpapi

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"strings"
	"time"
)

func (h *Router) send(w http.ResponseWriter, r *http.Request) {
	accepted := time.Now()
	if !post(w, r) {
		return
	}
	var req domain.SendMessageRequest
	if !decode(w, r, &req) {
		return
	}
	// Acceptance returns after validation, memory insertion and queue admission.
	msg, err := h.Service.SendMessage(req, accepted)
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		errMsg := err.Error()
		id := req.ID
		if msg != nil {
			id = msg.ID
		}
		respond(w, map[string]interface{}{"error": errMsg, "message": errMsg, "errorMessage": errMsg, "errorCode": domain.DeliveryErrorCode(err), "status": "FAILED", "id": id, "payload": msg})
		return
	}
	respond(w, msg)
}
func (h *Router) messages(w http.ResponseWriter, r *http.Request) {
	accepted := time.Now()
	path := strings.TrimPrefix(r.URL.Path, "/api/messages/")
	if path == "typing" {
		h.typing(w, r, accepted)
		return
	}
	if strings.HasSuffix(path, "/read") {
		h.read(w, r, strings.TrimSuffix(path, "/read"))
		return
	}
	if r.Method == http.MethodDelete {
		scope := r.URL.Query().Get("scope")
		if err := h.Service.ClearMessages(path, scope); err != nil {
			http.Error(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		respond(w, map[string]interface{}{"success": true, "scope": scope, "peerId": path})
		return
	}
	if r.URL.Query().Get("sync") == "true" {
		if store, ok := h.Service.Store.(interface {
			ScopedHistory(string) domain.ScopedHistory
		}); ok {
			respond(w, store.ScopedHistory(path))
			return
		}
	}
	respond(w, h.Service.History(path))
}
func (h *Router) read(w http.ResponseWriter, r *http.Request, peer string) {
	var body map[string]string
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	h.Service.ReadConversation(peer, body["messageId"])
	respond(w, map[string]string{"status": "marked_read", "peerId": peer})
}
func (h *Router) typing(w http.ResponseWriter, r *http.Request, accepted time.Time) {
	if !post(w, r) {
		return
	}
	var req struct {
		DiagnosticID string `json:"diagnosticId"`
		TargetPeerID string `json:"targetPeerId"`
		IsTyping     bool   `json:"isTyping"`
		Counter      uint64 `json:"counter"`
	}
	if !decode(w, r, &req) {
		return
	}
	h.Service.SetTyping(req.DiagnosticID, req.TargetPeerID, req.IsTyping, accepted, req.Counter)
	respond(w, map[string]interface{}{"success": true})
}
