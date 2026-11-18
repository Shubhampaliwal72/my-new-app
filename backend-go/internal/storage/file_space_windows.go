//go:build windows

package storage

import (
	"path/filepath"
	"strings"
	"syscall"
	"unsafe"
)

func nativeFileSpace(directory string) (string, uint64, error) {
	return nativeFileSpaceProbe()(directory)
}

func nativeFileSpaceProbe() func(string) (string, uint64, error) {
	dll := syscall.NewLazyDLL("kernel32.dll")
	volumePath := dll.NewProc("GetVolumePathNameW")
	freeSpace := dll.NewProc("GetDiskFreeSpaceExW")
	return func(directory string) (string, uint64, error) {
		full, err := filepath.Abs(directory)
		if err != nil {
			return "", 0, err
		}
		name, err := syscall.UTF16PtrFromString(full)
		if err != nil {
			return "", 0, err
		}
		mount := make([]uint16, 1024)
		ok, _, err := volumePath.Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&mount[0])), uintptr(len(mount)))
		if ok == 0 {
			mount = make([]uint16, 32768)
			ok, _, err = volumePath.Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&mount[0])), uintptr(len(mount)))
		}
		if ok == 0 {
			return "", 0, err
		}
		var available uint64
		ok, _, err = freeSpace.Call(uintptr(unsafe.Pointer(name)), uintptr(unsafe.Pointer(&available)), 0, 0)
		if ok == 0 {
			return "", 0, err
		}
		return strings.ToLower(syscall.UTF16ToString(mount)), available, nil
	}
}
