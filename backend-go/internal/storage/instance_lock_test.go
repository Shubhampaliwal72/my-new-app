package storage

import "testing"

func TestOneWriterPerChatDirectoryAndReleaseOnClose(t *testing.T) {
	directory := t.TempDir()
	first, err := LockDataDirectory(directory)
	if err != nil {
		t.Fatal(err)
	}
	second, err := LockDataDirectory(directory)
	if err == nil {
		second.Close()
		first.Close()
		t.Fatal("two writers admitted")
	}
	first.Close()
	third, err := LockDataDirectory(directory)
	if err != nil {
		t.Fatal("stale file blocked restart", err)
	}
	third.Close()
}
