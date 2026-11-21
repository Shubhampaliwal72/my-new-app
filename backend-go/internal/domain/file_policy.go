package domain

import (
	"context"
	"fmt"
	"io"
	"os"
	"path"
	"strings"
	"unicode/utf8"
)

// Frontend advisory values in app-config.json are checked against these defaults.
const FolderFileLimit = 10000
const FolderPathDepth = 32
const FileJobLimit = 4
const FileDiskReserve uint64 = 256 * 1024 * 1024
const MaxAttachmentLimitBytes int64 = 1 << 40

type FileResourceError struct{ Kind, Reason string }

func (e FileResourceError) Error() string { return e.Reason }

func ValidateFolderPath(name string) error {
	if len(name) == 0 || len(name) > 4096 || !utf8.ValidString(name) || strings.ContainsAny(name, "\\:\x00") || path.IsAbs(name) || path.Clean(name) != name {
		return FileResourceError{"invalid", "Choose a folder with valid relative file paths."}
	}
	segments := strings.Split(name, "/")
	if len(segments) > FolderPathDepth {
		return FileResourceError{"limit", fmt.Sprintf("Folders can contain at most %d path segments. Choose a shallower folder.", FolderPathDepth)}
	}
	for _, segment := range segments {
		if segment == "" || segment == "." || segment == ".." || strings.ContainsAny(segment, "<>\"|?*") || strings.HasSuffix(segment, ".") || strings.HasSuffix(segment, " ") {
			return FileResourceError{"invalid", "Choose a folder with valid relative file paths."}
		}
		for _, r := range segment {
			if r < 32 {
				return FileResourceError{"invalid", "Choose a folder with valid relative file paths."}
			}
		}
	}
	return nil
}

// A job owns temporary files and reserves future disk writes, never user history.
// Prepare reserves a known attachment before READY; Writer budgets unknown ZIP bytes.
type FileJob interface {
	Prepare(int64) error
	Reader(io.Reader) io.Reader
	Writer(io.Writer) io.Writer
	TempFile() (*os.File, error)
	Close() error
}
type FileResourceStore interface{ BeginFileJob(string) (FileJob, error) }

type ContextReader struct {
	Context context.Context
	Source  io.Reader
}

func (r ContextReader) Read(p []byte) (int, error) {
	if err := r.Context.Err(); err != nil {
		return 0, err
	}
	return r.Source.Read(p)
}
