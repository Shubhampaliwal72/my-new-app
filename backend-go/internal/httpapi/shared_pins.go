package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net/http"
)

func (h *Router) sharedPins(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPut {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var req domain.PinSave
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, domain.PinFrameLimit))
	if err != nil || domain.DecodeEditJSON(raw, &req) != nil {
		http.Error(w, "invalid shared pin", http.StatusBadRequest)
		return
	}
	if err = h.Service.PinMessage(req); err != nil {
		groupError(w, err)
		return
	}
	respond(w, map[string]bool{"queued": true})
}
