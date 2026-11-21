package httpapi

import (
	"encoding/json"
	"io"
	"net/http"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (h *Router) attachmentPolicy(w http.ResponseWriter, r *http.Request) {
	policy := h.Service.AttachmentPolicy
	if policy == nil {
		http.NotFound(w, r)
		return
	}
	switch r.Method {
	case http.MethodGet:
		respond(w, map[string]int64{"maxFileBytes": policy.AttachmentPolicy()})
	case http.MethodPut:
		var request struct {
			MaxFileBytes int64 `json:"maxFileBytes"`
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&request); err != nil || decoder.Decode(new(any)) != io.EOF || request.MaxFileBytes < 0 || request.MaxFileBytes > domain.MaxAttachmentLimitBytes {
			http.Error(w, "Invalid per-file attachment limit", http.StatusBadRequest)
			return
		}
		if err := policy.SetAttachmentPolicy(request.MaxFileBytes); err != nil {
			http.Error(w, "Could not save the per-file attachment limit", http.StatusConflict)
			return
		}
		respond(w, map[string]int64{"maxFileBytes": policy.AttachmentPolicy()})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}
