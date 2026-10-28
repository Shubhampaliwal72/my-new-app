package storage

import (
	"fmt"
	"os"
	"path/filepath"
)

// Keep the handle open for the backend lifetime. The OS releases the lock after
// a crash, so a stale file never prevents a later startup.
func LockDataDirectory(directory string) (*os.File, error) {
	if err := os.MkdirAll(directory, 0700); err != nil {
		return nil, err
	}
	file, err := os.OpenFile(filepath.Join(directory, "service.lock"), os.O_CREATE|os.O_RDWR, 0600)
	if err != nil {
		return nil, err
	}
	if err = lockInstance(file); err != nil {
		file.Close()
		return nil, fmt.Errorf("another service is using this chat storage: %w", err)
	}
	return file, nil
}
