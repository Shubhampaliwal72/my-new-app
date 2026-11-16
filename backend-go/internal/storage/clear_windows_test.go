//go:build windows

package storage

import (
	"bytes"
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

func TestClearMigrationWindowsRenameSharingFailurePreservesOriginal(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "messengerdb.json")
	original := []byte(`{"schemaVersion":3,"messages":{}}`)
	if err := os.WriteFile(path, original, 0600); err != nil {
		t.Fatal(err)
	}
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		t.Fatal(err)
	}
	// Read/write sharing is allowed, but rename/delete sharing is withheld.
	handle, err := syscall.CreateFile(name, syscall.GENERIC_READ, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		t.Fatal(err)
	}
	func() {
		defer syscall.CloseHandle(handle)
		if s, err := New(dir, Options{}); err == nil || s != nil {
			t.Fatal("failed rename started writer")
		}
	}()
	if !bytes.Equal(readClearBytes(t, path), original) || !bytes.Equal(readClearBytes(t, path+".before-durable-clear-v4.bak"), original) {
		t.Fatal("Windows sharing failure changed original evidence")
	}
	s, err := New(dir, Options{})
	if err != nil {
		t.Fatal(err)
	}
	stopClearStore(s)
}
