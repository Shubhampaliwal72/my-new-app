package httpapi

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
)

func (h *Router) offline(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPost {
		var req struct {
			AppearOffline bool `json:"appearOffline"`
		}
		if !decode(w, r, &req) {
			return
		}
		h.Service.SetAppearOffline(req.AppearOffline)
		respond(w, map[string]interface{}{"appearOffline": h.Service.IsAppearOffline(), "success": true})
		return
	}
	respond(w, map[string]interface{}{"appearOffline": h.Service.IsAppearOffline()})
}
func (h *Router) observe(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	var o domain.ClientObservation
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, int64(h.Service.Config.ObservationBytes))).Decode(&o); err != nil {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	if !h.Service.Observe(o) {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
