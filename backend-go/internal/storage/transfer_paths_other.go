//go:build !windows

package storage

func rejectTransferReparse(string) error { return nil }
