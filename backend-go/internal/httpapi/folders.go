package httpapi

import (
	"archive/zip"
	"fmt"
	"io"
	"net/http"
	"os"
	"path"
	"strings"
)

// Folder entries are streamed into a ZIP on disk and never extracted here.
// Each path is bounded metadata; file bytes have no application size cap.
func (h *Router) uploadFolder(w http.ResponseWriter, r *http.Request) {
	if !post(w, r) {
		return
	}
	reader, err := r.MultipartReader()
	if err != nil {
		http.Error(w, "Could not read the selected folder", http.StatusBadRequest)
		return
	}
	file, err := os.CreateTemp("", "lymora-folder-*.zip")
	if err != nil {
		http.Error(w, "Not enough temporary storage for this folder", http.StatusInsufficientStorage)
		return
	}
	defer func() { file.Close(); os.Remove(file.Name()) }()
	archive := zip.NewWriter(file)
	seen := make(map[string]bool)
	count := 0
	fail := func(err error) {
		_ = archive.Close()
		http.Error(w, fmt.Sprintf("Folder could not be prepared: %v", err), http.StatusBadRequest)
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
		if part.FormName() != "path" {
			part.Close()
			fail(fmt.Errorf("missing file path"))
			return
		}
		raw, err := io.ReadAll(io.LimitReader(part, 4097))
		part.Close()
		relative := string(raw)
		if err != nil || !validArchivePath(relative) || seen[strings.ToLower(relative)] {
			fail(fmt.Errorf("invalid or duplicate folder entry"))
			return
		}
		seen[strings.ToLower(relative)] = true
		part, err = reader.NextPart()
		if err != nil || part.FormName() != "file" {
			if part != nil {
				part.Close()
			}
			fail(fmt.Errorf("missing file contents"))
			return
		}
		header := &zip.FileHeader{Name: relative, Method: zip.Store}
		header.SetMode(0600)
		entry, err := archive.CreateHeader(header)
		if err == nil {
			_, err = io.Copy(entry, part)
		}
		part.Close()
		if err != nil {
			fail(err)
			return
		}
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
	message, err := h.Service.UploadAttachment(r.URL.Query().Get("id"), r.URL.Query().Get("target"), name+".zip", "application/zip", stat.Size(), file)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	respond(w, message)
}

func validArchivePath(name string) bool {
	if len(name) == 0 || len(name) > 4096 || strings.ContainsAny(name, "\\:\x00") || path.IsAbs(name) || path.Clean(name) != name {
		return false
	}
	for _, segment := range strings.Split(name, "/") {
		if segment == "" || segment == "." || segment == ".." || strings.ContainsAny(segment, "<>\"|?*") || strings.HasSuffix(segment, ".") || strings.HasSuffix(segment, " ") {
			return false
		}
		for _, character := range segment {
			if character < 32 {
				return false
			}
		}
	}
	return true
}
