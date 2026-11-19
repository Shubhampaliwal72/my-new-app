package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net/http"
)

func (h *Router) sharedDeletions(w http.ResponseWriter, r *http.Request) {
	switch r.Method {
	case http.MethodGet:
		peer := r.URL.Query().Get("peerId")
		if peer == "" || len(peer) > 256 || len(r.URL.RawQuery) > 4096 {
			http.Error(w, "invalid deletion scope", http.StatusBadRequest)
			return
		}
		id := r.URL.Query().Get("messageId")
		original := r.URL.Query().Get("original")
		if id == "" && original == "" {
			respond(w, h.Service.SharedDeletionStatuses(peer))
			return
		}
		review, err := h.Service.ReviewSharedDelete(domain.DeleteSave{PeerID: peer, MessageID: id, Original: original})
		if err != nil {
			groupError(w, err)
			return
		}
		respond(w, review)
	case http.MethodPut:
		var req domain.DeleteSave
		raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, domain.DeleteFrameLimit))
		if err != nil || domain.DecodeEditJSON(raw, &req) != nil {
			http.Error(w, "invalid shared deletion request", http.StatusBadRequest)
			return
		}
		if err := h.Service.SaveSharedDelete(req); err != nil {
			groupError(w, err)
			return
		}
		respond(w, map[string]bool{"queued": true})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}
