package storage

import (
	"bytes"
	"fmt"
	"os"
)

func preserveExactClearBackup(path string, data []byte) (err error) {
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	if os.IsExist(err) {
		info, e := os.Lstat(path)
		if e != nil {
			return e
		}
		if !info.Mode().IsRegular() {
			return fmt.Errorf("clear migration backup must be regular")
		}
		previous, e := os.ReadFile(path)
		if e != nil {
			return e
		}
		if !bytes.Equal(previous, data) {
			return fmt.Errorf("clear migration backup differs; preserve both files for recovery")
		}
		return nil
	}
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = os.Remove(path)
		}
	}()
	if _, err = f.Write(data); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err == nil {
		err = closeErr
	}
	return err
}
