//go:build windows

package storage

import (
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

func TestHistoryWindowsSharingViolationPreservesFileAndBlocksWriter(t *testing.T) {
	dir := t.TempDir()
	filename := filepath.Join(dir, "messengerdb.json")
	original := []byte(`{"schemaVersion":3,"messages":{"peer":[]}}`)
	writeHistoryFixture(t, filename, original)
	name, err := syscall.UTF16PtrFromString(filename)
	if err != nil {
		t.Fatal(err)
	}
	// Reproduce a real unreadable regular file without editing user ACLs.
	handle, err := syscall.CreateFile(name, syscall.GENERIC_READ, 0, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
	if err != nil {
		t.Fatal(err)
	}
	func() {
		defer syscall.CloseHandle(handle)
		if _, err := os.ReadFile(filename); err == nil {
			t.Fatal("sharing violation fixture is readable")
		}
		for restart := 0; restart < 2; restart++ {
			if s, err := New(dir, Options{}); err == nil || s != nil {
				t.Fatal("unreadable history accepted")
			}
		}
	}()
	assertHistoryBytes(t, filename, original)
	// Once the external lock is released, the same original file opens normally.
	s, err := New(dir, Options{})
	if err != nil {
		t.Fatal(err)
	}
	stopHistoryWriter(t, s)
}
