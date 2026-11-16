package httpapi

import (
	"net/http"

	"github.com/yourname/messenger-backend/internal/app"
)

func (h *Router) clear(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		view, err := h.Service.ClearStatus(r.URL.Query().Get("peerId"), r.URL.Query().Get("scope"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		respond(w, view)
		return
	}
	if !post(w, r) {
		return
	}
	var command app.ClearCommand
	if !decode(w, r, &command) {
		return
	}
	view, err := h.Service.ClearAction(command)
	if err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	if view.State == "pending" {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusAccepted)
	}
	respond(w, view)
}
