package storage

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"

	"github.com/yourname/messenger-backend/internal/domain"
)

type transferCheckpoint struct {
	Version    int    `json:"version"`
	Descriptor string `json:"descriptor"`
	Offset     string `json:"offset"`
	Prefix     string `json:"prefix"`
	Generation string `json:"generation"`
}

func (s *Store) transferPaths(id string) (string, string, error) {
	if !domain.ClearHex(id, 16) {
		return "", "", fmt.Errorf("invalid transfer ID")
	}
	root := filepath.Dir(s.DataFile)
	if err := safeTransferPath(root, true); err != nil {
		return "", "", err
	}
	dir := filepath.Join(root, "transfers-v1")
	if err := os.Mkdir(dir, 0700); err != nil && !os.IsExist(err) {
		return "", "", err
	}
	if err := safeTransferPath(dir, true); err != nil {
		return "", "", err
	}
	return filepath.Join(dir, id+".part"), filepath.Join(dir, id+".json"), nil
}

func safeTransferPath(path string, directory bool) error {
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if info.Mode()&os.ModeSymlink != 0 || directory && !info.IsDir() || !directory && !info.Mode().IsRegular() {
		return fmt.Errorf("transfer recovery required: unexpected path type")
	}
	return rejectTransferReparse(path)
}

func readTransferCheckpoint(path string) (transferCheckpoint, error) {
	var c transferCheckpoint
	if err := safeTransferPath(path, false); err != nil {
		return c, err
	}
	f, err := os.Open(path)
	if err != nil {
		return c, err
	}
	defer f.Close()
	b, err := io.ReadAll(io.LimitReader(f, 4097))
	if err != nil || len(b) > 4096 {
		return c, fmt.Errorf("invalid transfer checkpoint size")
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err = d.Decode(&c); err != nil {
		return c, err
	}
	if d.Decode(new(any)) != io.EOF {
		return c, fmt.Errorf("trailing checkpoint data")
	}
	if c.Version != 1 || !domain.ClearHex(c.Descriptor, 32) || !domain.ClearHex(c.Prefix, 32) || !domain.ClearHex(c.Generation, 16) {
		return c, fmt.Errorf("invalid transfer checkpoint; preserve files for recovery")
	}
	return c, nil
}

func (s *Store) transferFault(stage string) error {
	if s.Options.FileIOFault != nil {
		return s.Options.FileIOFault("resume-" + stage)
	}
	return nil
}

// A failed replace poisons this job until reopening and revalidating its bytes.
// Never retry using an old in-memory offset after an uncertain replacement.
func (s *Store) writeTransferCheckpoint(id, path string, c transferCheckpoint) (err error) {
	b, err := json.Marshal(c)
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".checkpoint-*")
	if err != nil {
		return err
	}
	defer func() { f.Close(); os.Remove(f.Name()) }()
	if err = s.transferFault("checkpoint-write"); err == nil {
		_, err = f.Write(b)
	}
	if err != nil {
		return err
	}
	if err = s.transferFault("checkpoint-sync"); err == nil {
		err = f.Sync()
	}
	if err != nil {
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	if err = s.transferFault("checkpoint-replace"); err != nil {
		return err
	}
	if err = replaceHistory(f.Name(), path); err == nil {
		err = s.transferFault("checkpoint-after-replace")
	}
	if err != nil {
		if s.transferFaults == nil {
			s.transferFaults = map[string]error{}
		}
		s.transferFaults[id] = err
	}
	return err
}
