package httpapi

import (
	"errors"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
)

func fileError(w http.ResponseWriter, err error) {
	code := http.StatusBadRequest
	var resource domain.FileResourceError
	if errors.As(err, &resource) {
		switch resource.Kind {
		case "busy":
			code = http.StatusTooManyRequests
			w.Header().Set("Retry-After", "2")
		case "disk":
			code = http.StatusInsufficientStorage
		case "limit", "quota":
			code = http.StatusRequestEntityTooLarge
		}
	}
	http.Error(w, err.Error(), code)
}
