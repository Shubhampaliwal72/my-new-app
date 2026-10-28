//go:build windows

package storage

import (
	"os"
	"syscall"
	"unsafe"
)

func lockInstance(file *os.File) error {
	var offset syscall.Overlapped
	proc := syscall.NewLazyDLL("kernel32.dll").NewProc("LockFileEx")
	result, _, err := proc.Call(file.Fd(), 3, 0, 1, 0, uintptr(unsafe.Pointer(&offset)))
	if result == 0 {
		return err
	}
	return nil
}
