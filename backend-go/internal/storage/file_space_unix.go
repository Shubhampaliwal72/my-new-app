//go:build linux || darwin

package storage

import (
	"fmt"
	"syscall"
)

func nativeFileSpaceProbe() func(string) (string, uint64, error) { return nativeFileSpace }

func nativeFileSpace(directory string) (string, uint64, error) {
	var volume syscall.Stat_t
	if err := syscall.Stat(directory, &volume); err != nil {
		return "", 0, err
	}
	var stat syscall.Statfs_t
	if err := syscall.Statfs(directory, &stat); err != nil {
		return "", 0, err
	}
	return fmt.Sprint(volume.Dev), uint64(stat.Bavail) * uint64(stat.Bsize), nil
}
