//go:build !windows && !linux && !darwin

package storage

import "fmt"

func nativeFileSpaceProbe() func(string) (string, uint64, error) { return nativeFileSpace }

func nativeFileSpace(string) (string, uint64, error) {
	return "", 0, fmt.Errorf("disk availability checks are not supported on this platform")
}
