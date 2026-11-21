package httpapi

import (
	"github.com/yourname/messenger-backend/internal/app"
	"net/http"
)

type Router struct{ Service *app.Service }

// New is the public server boundary: a missing credential always fails closed.
func New(service *app.Service, localToken string) http.Handler {
	return LocalAccess(Routes(service), localToken)
}

// Routes composes handlers without listener policy, for isolated contract tests.
// Production listeners must use New, never Routes directly.
func Routes(service *app.Service) http.Handler {
	h := &Router{Service: service}
	mux := http.NewServeMux()
	h.registerQueries(mux)
	h.registerCommands(mux)
	if service.Security != nil {
		mux.Handle("/api/security", service.Security)
	}
	mux.HandleFunc("/ws", service.HandleWebSocket)
	mux.HandleFunc("/ws-messenger", service.HandleWebSocket)
	return mux
}
func (h *Router) registerQueries(mux *http.ServeMux) {
	s := h.Service
	mux.HandleFunc("/api/search", h.search)
	mux.HandleFunc("/api/health", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Health()) })
	mux.HandleFunc("/api/metrics/memory", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Memory()) })
	for _, path := range []string{"/api/peers", "/api/peers/all"} {
		mux.HandleFunc(path, func(w http.ResponseWriter, r *http.Request) { respond(w, s.Peers(false)) })
	}
	mux.HandleFunc("/api/peers/online", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Peers(true)) })
	mux.HandleFunc("/api/profile/refresh", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Profile()) })
	mux.HandleFunc("/api/network/adapters", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Adapters()) })
	mux.HandleFunc("/api/status", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Status()) })
	mux.HandleFunc("/api/diagnostics", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Diagnostics()) })
	mux.HandleFunc("/api/diagnostics/timings", func(w http.ResponseWriter, r *http.Request) { respond(w, s.Timings()) })
	mux.HandleFunc("/api/user-backup", h.userBackup)
	mux.HandleFunc("/api/storage/attachments", h.attachmentInventory)
	mux.HandleFunc("/api/storage/attachments/policy", h.attachmentPolicy)
}
func (h *Router) registerCommands(mux *http.ServeMux) {
	mux.HandleFunc("/api/clear", h.clear)
	mux.HandleFunc("/api/local-messages", h.localMessages)
	mux.HandleFunc("/api/message-edits", h.sharedEdits)
	mux.HandleFunc("/api/message-deletions", h.sharedDeletions)
	mux.HandleFunc("/api/message-reactions", h.sharedReactions)
	mux.HandleFunc("/api/message-pins", h.sharedPins)
	mux.HandleFunc("/api/scheduled", h.scheduled)
	mux.HandleFunc("/api/scheduled/", h.scheduled)
	mux.HandleFunc("/api/groups", h.groups)
	mux.HandleFunc("/api/groups/", h.group)
	mux.HandleFunc("/api/files", h.uploadAttachment)
	mux.HandleFunc("/api/files/folder", h.uploadFolder)
	mux.HandleFunc("/api/files/transfers", h.inboundFileTransfers)
	mux.HandleFunc("/api/files/transfers/", h.inboundFileTransfer)
	mux.HandleFunc("/api/files/resumable/settings", h.resumableTransferSettings)
	mux.HandleFunc("/api/files/resumable", h.resumableTransfers)
	mux.HandleFunc("/api/files/resumable/", h.resumableTransfer)
	mux.HandleFunc("/api/files/", h.attachment)
	mux.HandleFunc("/api/peers/manual", h.manual)
	mux.HandleFunc("/api/peers/ping", h.ping)
	mux.HandleFunc("/api/peers/scan", h.scan)
	mux.HandleFunc("/api/peers/rescan", h.scan)
	mux.HandleFunc("/api/profile", h.profile)
	mux.HandleFunc("/api/network/refresh", h.network)
	mux.HandleFunc("/api/messages", h.send)
	mux.HandleFunc("/api/messages/", h.messages)
	mux.HandleFunc("/api/settings/appear-offline", h.offline)
	mux.HandleFunc("/api/peers/prewarm", h.prewarm)
	mux.HandleFunc("/api/connections/reset", h.reset)
	mux.HandleFunc("/api/diagnostics/events", h.observe)
}
