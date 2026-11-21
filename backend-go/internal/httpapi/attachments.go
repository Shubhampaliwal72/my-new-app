package httpapi

import (
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (h *Router) attachmentInventory(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	inventory, err := h.Service.AttachmentInventory()
	if err != nil {
		http.Error(w, "Attachment inventory is unavailable", http.StatusServiceUnavailable)
		return
	}
	respond(w, inventory)
}

func (h *Router) resumableTransfers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if h.Service.ResumableFiles == nil {
		respond(w, []domain.TransferView{})
		return
	}
	conversation := r.URL.Query().Get("conversation")
	if conversation == "" || len(conversation) > 512 {
		http.Error(w, "A valid conversation is required", http.StatusBadRequest)
		return
	}
	respond(w, h.Service.ResumableFiles.ResumableTransferViews(conversation))
}

func (h *Router) resumableTransferSettings(w http.ResponseWriter, r *http.Request) {
	if h.Service.ResumableFiles == nil {
		http.NotFound(w, r)
		return
	}
	switch r.Method {
	case http.MethodGet:
		respond(w, map[string]int64{"budgetBytes": h.Service.ResumableFiles.TransferBudget()})
	case http.MethodPut:
		var request struct {
			BudgetBytes int64 `json:"budgetBytes"`
		}
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&request); err != nil || decoder.Decode(new(any)) != io.EOF || request.BudgetBytes < 0 || request.BudgetBytes > 1<<50 {
			http.Error(w, "Invalid resume storage budget", http.StatusBadRequest)
			return
		}
		if err := h.Service.ResumableFiles.SetTransferBudget(request.BudgetBytes); err != nil {
			http.Error(w, "Could not save resume storage budget", http.StatusConflict)
			return
		}
		respond(w, map[string]int64{"budgetBytes": h.Service.ResumableFiles.TransferBudget()})
	default:
		w.WriteHeader(http.StatusMethodNotAllowed)
	}
}

func (h *Router) resumableTransfer(w http.ResponseWriter, r *http.Request) {
	if h.Service.ResumableFiles == nil {
		http.NotFound(w, r)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/files/resumable/")
	conversation := r.URL.Query().Get("conversation")
	if id == "" || strings.Contains(id, "/") || conversation == "" || len(conversation) > 512 {
		http.Error(w, "Invalid transfer scope", http.StatusBadRequest)
		return
	}
	if r.Method == http.MethodDelete {
		if err := h.Service.ResumableFiles.DiscardTransfer(id, conversation); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if !post(w, r) {
		return
	}
	var req struct {
		Action string `json:"action"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1024))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&req); err != nil {
		http.Error(w, "Invalid transfer control", http.StatusBadRequest)
		return
	}
	if err := decoder.Decode(new(any)); err != io.EOF {
		http.Error(w, "Invalid transfer control", http.StatusBadRequest)
		return
	}
	if req.Action == "send-from-beginning" {
		if err := h.Service.ResumableFiles.SendTransferFromBeginning(id, conversation); err != nil {
			http.Error(w, err.Error(), http.StatusConflict)
			return
		}
		respond(w, map[string]string{"status": "queued-from-beginning"})
		return
	}
	if err := h.Service.ResumableFiles.ControlTransfer(id, conversation, req.Action); err != nil {
		http.Error(w, err.Error(), http.StatusConflict)
		return
	}
	respond(w, map[string]string{"status": "confirmed"})
}

func (h *Router) inboundFileTransfers(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if h.Service.InboundFiles == nil {
		respond(w, []domain.InboundFileTransfer{})
		return
	}
	conversation := r.URL.Query().Get("conversation")
	if conversation == "" || len(conversation) > 512 {
		http.Error(w, "A valid conversation is required", http.StatusBadRequest)
		return
	}
	respond(w, h.Service.InboundFiles.InboundFileTransfers(conversation))
}

func (h *Router) inboundFileTransfer(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodDelete {
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	if h.Service.InboundFiles == nil {
		http.NotFound(w, r)
		return
	}
	id := strings.TrimPrefix(r.URL.Path, "/api/files/transfers/")
	conversation := r.URL.Query().Get("conversation")
	if id == "" || strings.Contains(id, "/") || conversation == "" || len(conversation) > 512 {
		http.Error(w, "Invalid active transfer", http.StatusBadRequest)
		return
	}
	if !h.Service.InboundFiles.CancelInboundFileTransfer(id, conversation) {
		http.NotFound(w, r)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *Router) uploadAttachment(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	job, err := h.Service.BeginFileJob()
	if err != nil {
		fileError(w, err)
		return
	}
	defer job.Close()
	body := domain.ContextReader{Context: r.Context(), Source: r.Body}
	if !strings.HasPrefix(r.Header.Get("Content-Type"), "multipart/form-data") {
		if r.ContentLength < 0 {
			http.Error(w, "File size is required", http.StatusLengthRequired)
			return
		}
		message, err := h.Service.UploadAttachmentContext(r.Context(), r.URL.Query().Get("id"), r.URL.Query().Get("target"), r.URL.Query().Get("name"), r.Header.Get("Content-Type"), r.ContentLength, job.Reader(body))
		if err != nil {
			fileError(w, err)
			return
		}
		respond(w, message)
		return
	}
	// Stream the compatibility form through the same owned disk budget. Never
	// allow ParseMultipartForm to spool arbitrary extra parts in the OS temp dir.
	r.Body = struct {
		io.Reader
		io.Closer
	}{body, r.Body}
	reader, err := r.MultipartReader()
	if err != nil {
		fileError(w, fmt.Errorf("could not read file form"))
		return
	}
	part, err := reader.NextPart()
	if err != nil || part.FormName() != "file" || part.FileName() == "" {
		fileError(w, fmt.Errorf("a single file part is required"))
		return
	}
	file, err := job.TempFile()
	if err != nil {
		fileError(w, err)
		return
	}
	name, kind := part.FileName(), part.Header.Get("Content-Type")
	size, err := io.Copy(job.Writer(file), part)
	if err != nil {
		fileError(w, err)
		return
	}
	if _, err = reader.NextPart(); err != io.EOF {
		fileError(w, fmt.Errorf("send one file per upload"))
		return
	}
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		fileError(w, err)
		return
	}
	message, err := h.Service.UploadAttachmentContext(r.Context(), r.URL.Query().Get("id"), r.URL.Query().Get("target"), name, kind, size, job.Reader(domain.ContextReader{Context: r.Context(), Source: file}))
	if err != nil {
		fileError(w, err)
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
