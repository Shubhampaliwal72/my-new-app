package storage

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
)

// Replacement may already be visible when a final durability barrier fails.
// Never let a later flush overwrite that potentially committed clear ledger.
type historyReplaceUncertain struct{ cause error }

func (e *historyReplaceUncertain) Error() string {
	return "history replacement needs restart/recovery: " + e.cause.Error()
}
func (e *historyReplaceUncertain) Unwrap() error { return e.cause }

// A fault hook is supplied only by fixture tests; the application leaves it nil.
func (s *Store) writeSnapshot(d *historySnapshot) error {
	return s.writeSnapshotTo(d, s.DataFile)
}

func (s *Store) writeSnapshotTo(d *historySnapshot, path string) error {
	if d.SchemaVersion >= 9 {
		if err := d.Transfers.Validate(); err != nil {
			return err
		}
	}
	data, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	f, err := os.CreateTemp(filepath.Dir(path), ".history-commit-*")
	if err != nil {
		return err
	}
	defer func() { _ = f.Close(); _ = os.Remove(f.Name()) }()
	fault := func(stage string) error {
		if s.Options.HistoryIOFault != nil {
			return s.Options.HistoryIOFault(stage)
		}
		return nil
	}
	if err = fault("write"); err == nil {
		if shortErr := fault("short-write"); shortErr != nil {
			return fmt.Errorf("short history write: %w", shortErr)
		}
		var n int
		n, err = f.Write(data)
		if err == nil && n != len(data) {
			err = fmt.Errorf("short history write")
		}
	}
	if err != nil {
		return err
	}
	if err = fault("sync"); err == nil {
		err = f.Sync()
	}
	if err != nil {
		return err
	}
	if err = fault("close"); err == nil {
		err = f.Close()
	}
	if err != nil {
		return err
	}
	if err = fault("rename"); err != nil {
		return err
	}
	err = replaceHistory(f.Name(), path)
	if err == nil {
		if barrierErr := fault("after-rename"); barrierErr != nil {
			err = &historyReplaceUncertain{cause: barrierErr}
		}
	}
	var uncertain *historyReplaceUncertain
	if errors.As(err, &uncertain) {
		// Every caller owns historyMu, including startup before a writer exists.
		s.historyError = err
	}
	return err
}
