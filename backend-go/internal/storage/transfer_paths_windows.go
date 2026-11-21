//go:build windows

package storage

import (
	"fmt"
	"syscall"
)

func rejectTransferReparse(path string) error {
	p, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	attrs, err := syscall.GetFileAttributes(p)
	if err != nil {
		return err
	}
	if attrs&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		return fmt.Errorf("transfer recovery required: reparse path")
	}
	return nil
}
