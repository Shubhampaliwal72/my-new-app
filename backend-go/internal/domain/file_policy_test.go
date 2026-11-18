package domain

import (
	"encoding/json"
	"os"
	"strings"
	"testing"
)

func TestFolderPolicyBoundariesAndFrontendContract(t *testing.T) {
	for _, path := range []string{"Root/a.txt", "图片/你好.txt", strings.Repeat("d/", 31) + "f"} {
		if err := ValidateFolderPath(path); err != nil {
			t.Fatalf("valid path %q: %v", path, err)
		}
	}
	for _, path := range []string{"", "../file", "/file", "Root//file", "Root/./file", "Root/../file", "C:/file", "Root\\file", "Root/a?b", "Root/bad.", "Root/bad ", "Root/\x00file", strings.Repeat("d/", 32) + "f", strings.Repeat("a", 4097), string([]byte{255})} {
		if err := ValidateFolderPath(path); err == nil {
			t.Fatalf("invalid path accepted: %q", path)
		}
	}
	data, err := os.ReadFile("../../app-config.json")
	if err != nil {
		t.Fatal(err)
	}
	var config struct {
		Limits struct {
			Files int `json:"folderFiles"`
			Depth int `json:"pathSegments"`
		} `json:"attachmentLimits"`
	}
	if err = json.Unmarshal(data, &config); err != nil {
		t.Fatal(err)
	}
	if config.Limits.Files != FolderFileLimit || config.Limits.Depth != FolderPathDepth {
		t.Fatal("frontend advisory limits differ from authoritative Go policy")
	}
}
