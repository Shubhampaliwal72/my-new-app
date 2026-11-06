package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"strings"
)

func groupError(w http.ResponseWriter, err error) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusBadRequest)
	respond(w, map[string]string{"errorMessage": err.Error()})
}
func (h *Router) groups(w http.ResponseWriter, r *http.Request) {
	if r.Method == http.MethodGet {
		respond(w, h.Service.GroupList())
		return
	}
	if !post(w, r) {
		return
	}
	var req domain.CreateGroupRequest
	if !decode(w, r, &req) {
		return
	}
	group, err := h.Service.CreateGroup(req)
	if err != nil {
		groupError(w, err)
		return
	}
	respond(w, group)
}
func (h *Router) group(w http.ResponseWriter, r *http.Request) {
	parts := strings.Split(strings.TrimPrefix(r.URL.Path, "/api/groups/"), "/")
	if len(parts) < 2 || parts[0] == "" {
		http.NotFound(w, r)
		return
	}
	id := parts[0]
	if len(parts) == 2 && parts[1] == "manage" {
		if !post(w, r) {
			return
		}
		var req domain.ManageGroupRequest
		if !decode(w, r, &req) {
			return
		}
		group, err := h.Service.ManageGroup(id, req)
		if err != nil {
			groupError(w, err)
			return
		}
		respond(w, group)
		return
	}
	if len(parts) == 2 && (parts[1] == "secure" || parts[1] == "accept") {
		if !post(w, r) {
			return
		}
		if err := h.Service.GroupSecurity(id, parts[1]); err != nil {
			groupError(w, err)
			return
		}
		respond(w, map[string]bool{"ok": true})
		return
	}
	if len(parts) == 2 && parts[1] == "messages" {
		if r.Method == http.MethodGet {
			list, err := h.Service.GroupHistory(id)
			if err != nil {
				groupError(w, err)
				return
			}
			respond(w, list)
			return
		}
		if !post(w, r) {
			return
		}
		var req domain.GroupSendRequest
		if !decode(w, r, &req) {
			return
		}
		message, err := h.Service.SendGroupMessage(id, req)
		if err != nil {
			groupError(w, err)
			return
		}
		respond(w, message)
		return
	}
	if len(parts) == 2 && parts[1] == "read" {
		if !post(w, r) {
			return
		}
		if err := h.Service.ReadGroup(id); err != nil {
			groupError(w, err)
			return
		}
		respond(w, map[string]bool{"ok": true})
		return
	}
	if len(parts) == 3 && parts[1] == "invitations" && parts[2] == "retry" {
		if !post(w, r) {
			return
		}
		if err := h.Service.RetryGroupInvitations(id); err != nil {
			groupError(w, err)
			return
		}
		respond(w, map[string]bool{"ok": true})
		return
	}
	http.NotFound(w, r)
}
