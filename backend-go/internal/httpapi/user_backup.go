package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"unicode/utf8"
)

const userBackupRequestLimit = 350 << 20

type userBackupRequest struct {
	Action   string `json:"action"`
	Password string `json:"password"`
	Archive  string `json:"archive,omitempty"`
}

func (h *Router) userBackup(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", http.MethodPost)
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if h.Service.UserBackups == nil {
		http.Error(w, "user backup service unavailable", http.StatusServiceUnavailable)
		return
	}
	var req userBackupRequest
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, userBackupRequestLimit))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		http.Error(w, "invalid backup request", http.StatusBadRequest)
		return
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		http.Error(w, "invalid backup request", http.StatusBadRequest)
		return
	}
	if utf8.RuneCountInString(req.Password) < 12 || utf8.RuneCountInString(req.Password) > 1024 {
		http.Error(w, "backup password must contain 12-1024 characters", http.StatusBadRequest)
		return
	}
	switch req.Action {
	case "export":
		archive, err := h.Service.UserBackups.ExportUserBackup(req.Password)
		if err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		respond(w, map[string]any{"archive": base64.StdEncoding.EncodeToString(archive), "format": "lymora-backup-v1"})
	case "restore":
		if req.Archive == "" || len(req.Archive) > userBackupRequestLimit*4/3 {
			http.Error(w, "backup archive is missing or too large", http.StatusRequestEntityTooLarge)
			return
		}
		archive, err := base64.StdEncoding.DecodeString(req.Archive)
		if err != nil {
			http.Error(w, "backup archive encoding is invalid", http.StatusBadRequest)
			return
		}
		result, err := h.Service.UserBackups.RestoreUserBackup(archive, req.Password)
		if err != nil {
			status := http.StatusUnprocessableEntity
			if strings.Contains(err.Error(), "history persistence") || strings.Contains(err.Error(), "pre-restore") || strings.Contains(err.Error(), "commit history") {
				status = http.StatusConflict
			}
			http.Error(w, err.Error(), status)
			return
		}
		respond(w, result)
	default:
		http.Error(w, "unsupported backup action", http.StatusBadRequest)
	}
}
