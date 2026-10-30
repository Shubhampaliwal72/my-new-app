package httpapi

import "testing"

func TestFolderArchivePathsStayRelative(t *testing.T) {
	for _, name := range []string{"../secret", "Root/../secret", "/absolute", "C:/file", "Root\\file", "Root/a\x00b", "Root/../x", "Root//x", "Root/file.", "Root/bad?.txt"} {
		if validArchivePath(name) {
			t.Errorf("unsafe archive path accepted: %q", name)
		}
	}
	for _, name := range []string{"Project/readme.txt", "Project/nested/notes.txt", "图片/你好.png"} {
		if !validArchivePath(name) {
			t.Errorf("valid archive path rejected: %q", name)
		}
	}
}
