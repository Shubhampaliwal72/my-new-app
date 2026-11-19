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

func TestFolderArchiveManifestRejectsConflictsButAllowsNestedEntries(t *testing.T) {
	for _, test := range []struct {
		name    string
		entries []struct{ path, kind string }
		wantErr bool
	}{
		{name: "nested directory and file", entries: []struct{ path, kind string }{{"Root/empty", "directory"}, {"Root/readme.txt", "file"}}},
		{name: "duplicate directory", entries: []struct{ path, kind string }{{"Root/empty", "directory"}, {"Root/EMPTY", "directory"}}, wantErr: true},
		{name: "file becomes directory parent", entries: []struct{ path, kind string }{{"Root/item", "file"}, {"Root/item/child", "file"}}, wantErr: true},
		{name: "directory conflicts with file", entries: []struct{ path, kind string }{{"Root/item", "file"}, {"Root/item", "directory"}}, wantErr: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			seen := map[string]string{}
			var gotErr bool
			for _, entry := range test.entries {
				if err := trackFolderArchivePath(seen, entry.path, entry.kind); err != nil {
					gotErr = true
					break
				}
			}
			if gotErr != test.wantErr {
				t.Fatalf("got error %v, want error %v", gotErr, test.wantErr)
			}
		})
	}
}
