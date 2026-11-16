package security

import (
	"bytes"
	"crypto/tls"
	"errors"
	"io"
	"net"
	"testing"
	"time"
)

// Observe/alter ciphertext below crypto/tls, never the application plaintext.
// Tests own these loopback sockets and keys; no installed profile is involved.
type recordTap struct {
	net.Conn
	record []byte
	tamper bool
}

func (c *recordTap) Write(data []byte) (int, error) {
	c.record = bytes.Clone(data)
	if c.tamper {
		data = bytes.Clone(data)
		data[len(data)-1] ^= 1
	}
	return c.Conn.Write(data)
}

func tappedData(t *testing.T, a, b *fixture) (*tls.Conn, *recordTap, net.Conn) {
	t.Helper()
	raw, err := net.DialTimeout("tcp", b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	tap := &recordTap{Conn: raw}
	client := tls.Client(tap, a.manager.tlsConfig(DataProtocol, b.manager.Identity.ID))
	t.Cleanup(func() { _ = client.Close() })
	_ = client.SetDeadline(time.Now().Add(2 * time.Second))
	if err = client.Handshake(); err != nil {
		t.Fatal(err)
	}
	var ready map[string]string
	if readControl(client, &ready) != nil || ready["ready"] != b.manager.Identity.ID || writeControl(client, map[string]string{"ready": a.manager.Identity.ID}) != nil {
		t.Fatal("paired readiness exchange failed")
	}
	select {
	case server := <-b.data:
		t.Cleanup(func() { _ = server.Close() })
		return client, tap, server
	case <-time.After(2 * time.Second):
		t.Fatal("paired connection not admitted")
		return nil, nil, nil
	}
}

func requireRecordRejected(t *testing.T, server net.Conn) {
	t.Helper()
	_ = server.SetReadDeadline(time.Now().Add(2 * time.Second))
	var received [512]byte
	n, err := server.Read(received[:])
	var timeout net.Error
	if n != 0 || err == nil || errors.As(err, &timeout) && timeout.Timeout() {
		t.Fatalf("record was not actively rejected: bytes=%d error=%v", n, err)
	}
}

func TestTLSRejectsModifiedAndReplayedRecords(t *testing.T) {
	for _, scenario := range []string{"modified", "same-connection-replay", "new-connection-replay"} {
		t.Run(scenario, func(t *testing.T) {
			a, b := newFixture(t), newFixture(t)
			pair(t, a, b)
			client, tap, server := tappedData(t, a, b)
			payload := []byte("private-message-and-binary-file-bytes\x00\xff")
			tap.tamper = scenario == "modified"
			if _, err := client.Write(payload); err != nil {
				t.Fatal(err)
			}
			if scenario == "modified" {
				requireRecordRejected(t, server)
				return
			}
			got := make([]byte, len(payload))
			_ = server.SetReadDeadline(time.Now().Add(2 * time.Second))
			if _, err := io.ReadFull(server, got); err != nil || !bytes.Equal(got, payload) {
				t.Fatalf("original encrypted record failed: %v", err)
			}
			record := bytes.Clone(tap.record)
			if len(record) <= len(payload) || bytes.Contains(record, payload) {
				t.Fatal("capture is not an encrypted TLS record")
			}
			if scenario == "new-connection-replay" {
				_ = client.Close()
				_ = server.Close()
				_, tap, server = tappedData(t, a, b)
			}
			if n, err := tap.Conn.Write(record); err != nil || n != len(record) {
				t.Fatalf("could not inject captured ciphertext: %d %v", n, err)
			}
			requireRecordRejected(t, server)
			// Rejection closes only the attacked session, not saved approval.
			if !a.manager.Trusted(b.manager.Identity.ID) || !b.manager.Trusted(a.manager.Identity.ID) {
				t.Fatal("bad ciphertext changed persisted device approval")
			}
			client, _, server = tappedData(t, a, b)
			if _, err := client.Write(payload); err != nil {
				t.Fatal(err)
			}
			_ = server.SetReadDeadline(time.Now().Add(2 * time.Second))
			if _, err := io.ReadFull(server, got); err != nil || !bytes.Equal(got, payload) {
				t.Fatalf("fresh approved session failed after attack: %v", err)
			}
		})
	}
}
