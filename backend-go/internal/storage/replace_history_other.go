//go:build !windows

package storage

import (
	"os"
	"path/filepath"
)

func replaceHistory(source, target string) error {
	if err := os.Rename(source, target); err != nil {
		return err
	}
	dir, err := os.Open(filepath.Dir(target))
	if err != nil {
		return &historyReplaceUncertain{cause: err}
	}
	defer dir.Close()
	if err := dir.Sync(); err != nil {
		return &historyReplaceUncertain{cause: err}
	}
	return nil
}
