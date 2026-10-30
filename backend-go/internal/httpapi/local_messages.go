package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
)

func (h *Router) localMessages(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodPut {
		var req domain.LocalEditRequest
		if !decode(w, r, &req) {
			return
		}
		edit, err := h.Service.EditLocalMessage(req)
		if err != nil {
			groupError(w, err)
			return
		}
		respond(w, edit)
		return
	}
	if r.Method != http.MethodDelete {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req struct {
		Peer string `json:"peerId"`
		ID   string `json:"messageId"`
	}
	if !decode(w, r, &req) {
		return
	}
	if err := h.Service.DeleteLocalMessage(req.Peer, req.ID); err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, map[string]bool{"success": true})
}
