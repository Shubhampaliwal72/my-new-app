package httpapi

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/app"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
)

func (h *Router) manual(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	var req domain.ManualPeerRequest
	if !decode(w, r, &req) {
		return
	}
	respond(w, h.Service.AddManualPeer(req))
}
func (h *Router) ping(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	var req app.PingRequest
	if !decode(w, r, &req) {
		return
	}
	result, err := h.Service.Ping(req)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, result)
}
func (h *Router) scan(w http.ResponseWriter, r *http.Request) { respond(w, h.Service.Scan()) }
func (h *Router) profile(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if r.Method == http.MethodPut {
		var req app.ProfileUpdate
		if err := json.NewDecoder(r.Body).Decode(&req); err == nil {
			h.Service.UpdateProfile(req)
		}
	}
	respond(w, h.Service.Profile())
}
func (h *Router) network(w http.ResponseWriter, r *http.Request) {
	respond(w, h.Service.NetworkRefresh(r.Method == http.MethodPost || r.URL.Query().Get("force") == "true"))
}
func (h *Router) prewarm(w http.ResponseWriter, r *http.Request) {
	peer := r.URL.Query().Get("peerId")
	if peer == "" && r.Method == http.MethodPost {
		var body struct {
			PeerID string `json:"peerId"`
		}
		_ = json.NewDecoder(r.Body).Decode(&body)
		peer = body.PeerID
	}
	h.Service.Prewarm(peer)
	respond(w, map[string]interface{}{"ok": true, "peerId": peer})
}
func (h *Router) reset(w http.ResponseWriter, r *http.Request) {
	h.Service.ResetConnections()
	respond(w, map[string]interface{}{"ok": true, "reset": true})
}
