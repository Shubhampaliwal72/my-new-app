package httpapi

import (
	"io"
	"net/http"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (h *Router) sharedReactions(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req domain.ReactionSave
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, domain.ReactionFrameLimit))
	if err != nil || domain.DecodeEditJSON(raw, &req) != nil {
		http.Error(w, "invalid message reaction", http.StatusBadRequest)
		return
	}
	if err = h.Service.ReactToMessage(req); err != nil {
		groupError(w, err)
		return
	}
	respond(w, map[string]bool{"queued": true})
}
