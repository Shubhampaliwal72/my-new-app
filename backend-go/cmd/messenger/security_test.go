package main

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"testing"
)

func TestProtectedStartupIdentityAndParentEOF(t *testing.T) {
	seed := base64.StdEncoding.EncodeToString(make([]byte, 32))
	identity, reader, err := readIdentity(bytes.NewBufferString(fmt.Sprintf("{\"version\":1,\"seed\":%q}\nremaining", seed)))
	if err != nil || identity == nil {
		t.Fatal(err)
	}
	if identity.ID != "device-v1-60533dac8bad0176a6a226b1bfdc8eb3796960c9cc3819efa936764d543a8b18" {
		t.Fatal("Go identity derivation differs from the Electron/Node interoperability vector")
	}
	remaining, err := io.ReadAll(reader)
	if err != nil || string(remaining) != "remaining" {
		t.Fatal("identity read lost parent-EOF input")
	}
	for _, input := range []string{"", `{"version":1,"seed":"short"}` + "\n", `{"version":2}` + "\n"} {
		if _, _, err := readIdentity(bytes.NewBufferString(input)); err == nil {
			t.Fatal("unsafe startup identity accepted")
		}
	}
}
func TestSecurityMigrationBacksUpHistoryWithoutRewriting(t *testing.T) {
	directory := t.TempDir()
	file := filepath.Join(directory, "messengerdb.json")
	data := []byte(`{"messages":{"legacy":[{"body":"keep history"}]}}`)
	if err := os.WriteFile(file, data, 0600); err != nil {
		t.Fatal(err)
	}
	if err := backupBeforeSecurity(directory); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{file, file + ".before-security-v1.bak"} {
		got, err := os.ReadFile(name)
		if err != nil || !bytes.Equal(got, data) {
			t.Fatal("historical data changed")
		}
	}
	if err := backupBeforeSecurity(directory); err != nil {
		t.Fatal("backup was not resumable")
	}
}
