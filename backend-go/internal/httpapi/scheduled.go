package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"strings"
)

func (h *Router) scheduled(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		jobs, err := h.Service.Schedules()
		if err != nil {
			http.Error(w, "Schedules unavailable", http.StatusServiceUnavailable)
			return
		}
		respond(w, jobs)
		return
	}
	if r.Method == http.MethodDelete {
		id := strings.TrimPrefix(r.URL.Path, "/api/scheduled/")
		var err error
		if r.URL.Query().Get("remove") == "1" {
			err = h.Service.RemoveSchedule(id)
		} else {
			err = h.Service.CancelSchedule(id)
		}
		if err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		respond(w, map[string]bool{"success": true})
		return
	}
	if r.Method != http.MethodPost && r.Method != http.MethodPut {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var job domain.ScheduledMessage
	if !decode(w, r, &job) {
		return
	}
	saved, err := h.Service.SaveSchedule(job)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, saved)
}
