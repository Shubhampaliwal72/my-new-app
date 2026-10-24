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
	// KNOWN-DEFECT: admitted sends wait without an overall timeout (fix in Step 3)
	msg, err := h.Service.SendMessage(req, accepted)
	w.Header().Set("Content-Type", "application/json")
	if err != nil {
		w.WriteHeader(http.StatusGatewayTimeout)
		errMsg := err.Error()
		// KNOWN-DEFECT: error path dereferences a potentially nil message (fix in Step 3)
		respond(w, map[string]interface{}{"error": errMsg, "message": errMsg, "errorMessage": errMsg, "status": "FAILED", "id": msg.ID, "payload": msg})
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
		h.Service.ClearMessages(path, scope)
		respond(w, map[string]interface{}{"success": true, "scope": scope, "peerId": path})
		return
	}
	respond(w, h.Service.History(path))
}
func (h *Router) read(w http.ResponseWriter, r *http.Request, peer string) {
	h.Service.MarkRead(peer)
	var body map[string]string
	if r.Body != nil {
		_ = json.NewDecoder(r.Body).Decode(&body)
	}
	if id, ok := body["messageId"]; ok && id != "" {
		h.Service.ReadReceipt(peer, id)
	}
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
	}
	if !decode(w, r, &req) {
		return
	}
	h.Service.SetTyping(req.DiagnosticID, req.TargetPeerID, req.IsTyping, accepted)
	respond(w, map[string]interface{}{"success": true})
}
