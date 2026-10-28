package httpapi

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"strconv"
)

func (h *Router) search(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	v := r.URL.Query()
	after, afterErr := strconv.ParseInt(v.Get("after"), 10, 64)
	before, beforeErr := strconv.ParseInt(v.Get("before"), 10, 64)
	offset, offsetErr := strconv.Atoi(v.Get("offset"))
	if v.Get("after") != "" && afterErr != nil || v.Get("before") != "" && beforeErr != nil || v.Get("offset") != "" && offsetErr != nil {
		http.Error(w, "invalid search filters", http.StatusBadRequest)
		return
	}
	result, err := h.Service.Search(domain.SearchQuery{Text: v.Get("q"), Sender: v.Get("sender"), Conversation: v.Get("conversation"), Kind: v.Get("kind"), After: after, Before: before, Offset: offset, Limit: 50})
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, result)
}
