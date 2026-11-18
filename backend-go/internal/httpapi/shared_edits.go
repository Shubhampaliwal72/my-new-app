package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net/http"
)

func (h *Router) sharedEdits(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req domain.SharedEditSave
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, domain.EditFrameLimit))
	if err != nil || domain.DecodeEditJSON(raw, &req) != nil {
		http.Error(w, "invalid shared edit request", http.StatusBadRequest)
		return
	}
	if err := h.Service.SaveSharedEdit(req); err != nil {
		groupError(w, err)
		return
	}
	respond(w, map[string]bool{"queued": true})
}
