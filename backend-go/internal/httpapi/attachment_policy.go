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
		perFile, total := policy.AttachmentLimits()
		respond(w, map[string]int64{"maxFileBytes": perFile, "maxStorageBytes": total})
	case http.MethodPut:
		var request struct {
			MaxFileBytes    *int64 `json:"maxFileBytes"`
			MaxStorageBytes *int64 `json:"maxStorageBytes"`
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&request); err != nil || decoder.Decode(new(any)) != io.EOF || request.MaxFileBytes == nil || *request.MaxFileBytes < 0 || *request.MaxFileBytes > domain.MaxAttachmentLimitBytes || request.MaxStorageBytes != nil && (*request.MaxStorageBytes < 0 || *request.MaxStorageBytes > domain.MaxAttachmentLimitBytes) {
			http.Error(w, "Invalid attachment limits", http.StatusBadRequest)
			return
		}
		_, currentStorage := policy.AttachmentLimits()
		if request.MaxStorageBytes != nil {
			currentStorage = *request.MaxStorageBytes
		}
		if err := policy.SetAttachmentLimits(*request.MaxFileBytes, currentStorage); err != nil {
			http.Error(w, "Could not save the attachment limits", http.StatusConflict)
			return
		}
		perFile, total := policy.AttachmentLimits()
		respond(w, map[string]int64{"maxFileBytes": perFile, "maxStorageBytes": total})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}
