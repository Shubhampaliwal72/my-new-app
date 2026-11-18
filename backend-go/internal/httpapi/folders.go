package httpapi

import (
	"archive/zip"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net/http"
	"strings"
)

// Folder entries are streamed into a ZIP on disk and never extracted here.
// Each path is bounded metadata; file bytes have no application size cap.
func (h *Router) uploadFolder(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	job, err := h.Service.BeginFileJob()
	if err != nil {
		fileError(w, err)
		return
	}
	defer job.Close()
	r.Body = struct {
		io.Reader
		io.Closer
	}{domain.ContextReader{Context: r.Context(), Source: r.Body}, r.Body}
	reader, err := r.MultipartReader()
	if err != nil {
		http.Error(w, "Could not read the selected folder", http.StatusBadRequest)
		return
	}
	file, err := job.TempFile()
	if err != nil {
		http.Error(w, "Not enough temporary storage for this folder", http.StatusInsufficientStorage)
		return
	}
	archive := zip.NewWriter(job.Writer(file))
	seen := make(map[string]bool)
	count := 0
	fail := func(err error) {
		fileError(w, fmt.Errorf("Folder could not be prepared: %w", err))
	}
	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			fail(err)
			return
		}
		if count >= domain.FolderFileLimit {
			fail(domain.FileResourceError{Kind: "limit", Reason: fmt.Sprintf("Folders can contain at most %d files. Split this folder before sending.", domain.FolderFileLimit)})
			return
		}
		if part.FormName() != "path" {
			fail(fmt.Errorf("missing file path"))
			return
		}
		raw, err := io.ReadAll(io.LimitReader(part, 4097))
		relative := string(raw)
		if pathErr := domain.ValidateFolderPath(relative); pathErr != nil {
			fail(pathErr)
			return
		}
		if err != nil || seen[strings.ToLower(relative)] {
			fail(fmt.Errorf("invalid or duplicate folder entry"))
			return
		}
		part.Close()
		seen[strings.ToLower(relative)] = true
		part, err = reader.NextPart()
		if err != nil || part.FormName() != "file" {
			fail(fmt.Errorf("missing file contents"))
			return
		}
		header := &zip.FileHeader{Name: relative, Method: zip.Store}
		header.SetMode(0600)
		entry, err := archive.CreateHeader(header)
		if err == nil {
			_, err = io.Copy(entry, part)
		}
		if err != nil {
			fail(err)
			return
		}
		part.Close()
		count++
	}
	if count == 0 {
		fail(fmt.Errorf("this folder contains no readable files"))
		return
	}
	if err = archive.Close(); err != nil {
		fail(err)
		return
	}
	stat, err := file.Stat()
	if err != nil {
		http.Error(w, "Could not read the prepared folder", http.StatusInternalServerError)
		return
	}
	if _, err = file.Seek(0, io.SeekStart); err != nil {
		http.Error(w, "Could not read the prepared folder", http.StatusInternalServerError)
		return
	}
	name := r.URL.Query().Get("name")
	if name == "" {
		name = "Folder"
	}
	message, err := h.Service.UploadAttachmentContext(r.Context(), r.URL.Query().Get("id"), r.URL.Query().Get("target"), name+".zip", "application/zip", stat.Size(), job.Reader(domain.ContextReader{Context: r.Context(), Source: file}))
	if err != nil {
		fileError(w, err)
		return
	}
	respond(w, message)
}

func validArchivePath(name string) bool {
	return domain.ValidateFolderPath(name) == nil
}
