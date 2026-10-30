package httpapi

import (
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"
)

func (h *Router) uploadAttachment(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if r.ContentLength < 0 {
			http.Error(w, "File size is required", http.StatusLengthRequired)
			return
		}
		message, err := h.Service.UploadAttachment(r.URL.Query().Get("id"), r.URL.Query().Get("target"), r.URL.Query().Get("name"), r.Header.Get("Content-Type"), r.ContentLength, r.Body)
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		respond(w, message)
		return
	}
	// Compatibility with existing clients; file parts spill to disk, not RAM.
	if err := r.ParseMultipartForm(1024 * 1024); err != nil {
		http.Error(w, "Could not read file. Check available storage and retry.", http.StatusBadRequest)
		return
	}
	if r.MultipartForm != nil {
		defer r.MultipartForm.RemoveAll()
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		http.Error(w, "A file is required", http.StatusBadRequest)
		return
	}
	defer file.Close()
	message, err := h.Service.UploadAttachment(r.URL.Query().Get("id"), r.URL.Query().Get("target"), header.Filename, header.Header.Get("Content-Type"), header.Size, file)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, message)
}
func (h *Router) attachment(w http.ResponseWriter, r *http.Request) {
	id := strings.TrimPrefix(r.URL.Path, "/api/files/")
	if strings.HasSuffix(id, "/thumbnail") {
		if r.Method != http.MethodGet {
			w.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		data, err := h.Service.Thumbnail(strings.TrimSuffix(id, "/thumbnail"))
		if err != nil {
			http.Error(w, "Image preview is unavailable. Download the original file instead.", http.StatusNotFound)
			return
		}
		w.Header().Set("Content-Type", "image/png")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Cache-Control", "private, max-age=86400")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; sandbox")
		_, _ = w.Write(data)
		return
	}
	if strings.HasSuffix(id, "/send") {
		if !post(w, r) {
			return
		}
		message, err := h.Service.QueueAttachment(r.URL.Query().Get("id"), r.URL.Query().Get("target"), strings.TrimSuffix(id, "/send"))
		if err != nil {
			http.Error(w, err.Error(), http.StatusBadRequest)
			return
		}
		respond(w, message)
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	meta, file, err := h.Service.Attachment(id)
	if err != nil {
		http.NotFound(w, r)
		return
	}
	defer file.Close()
	w.Header().Set("Content-Type", "application/octet-stream")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": meta.Name}))
	w.Header().Set("Content-Length", fmt.Sprint(meta.Size))
	if r.Method == http.MethodGet {
		_, _ = io.Copy(w, file)
	}
}
