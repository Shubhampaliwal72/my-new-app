//go:build windows

package security

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"syscall"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestTrustMigrationWindowsReadAndRenameFailuresPreserveOriginal(t *testing.T) {
	for _, share := range []uint32{0, syscall.FILE_SHARE_READ | syscall.FILE_SHARE_WRITE} {
		t.Run(map[bool]string{true: "read-locked", false: "rename-locked"}[share == 0], func(t *testing.T) {
			f := newFixture(t)
			original, _ := json.Marshal(trustFile{1, f.manager.Identity.ID, map[string]Contact{}})
			if err := os.WriteFile(f.manager.path, original, 0600); err != nil {
				t.Fatal(err)
			}
			name, err := syscall.UTF16PtrFromString(f.manager.path)
			if err != nil {
				t.Fatal(err)
			}
			handle, err := syscall.CreateFile(name, syscall.GENERIC_READ, share, nil, syscall.OPEN_EXISTING, syscall.FILE_ATTRIBUTE_NORMAL, 0)
			if err != nil {
				t.Fatal(err)
			}
			func() {
				defer syscall.CloseHandle(handle)
				loaded, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil })
				if err == nil || loaded != nil {
					t.Fatal("locked-file migration unexpectedly succeeded")
				}
			}()
			got, err := os.ReadFile(f.manager.path)
			if err != nil || !bytes.Equal(got, original) {
				t.Fatal("failed migration changed original bytes")
			}
			loaded, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil })
			if err != nil {
				t.Fatal("recovery after releasing handle failed", err)
			}
			loaded.Close()
			backup, err := os.ReadFile(f.manager.path + ".before-explicit-pairing-v2.bak")
			if err != nil || !bytes.Equal(backup, original) {
				t.Fatal("original backup changed")
			}
		})
	}
}
