package main

import (
	"bufio"
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"net"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func directSocket(t *testing.T, a, b *secureFixture) net.Conn {
	t.Helper()
	conn, err := a.e.security.Dial(b.e.store.GetSelfPeer().ID, b.e.network.Listener.Addr().String(), 2*time.Second)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
	return conn
}

func directFrame(a, b *secureFixture, id string) domain.MessagePayload {
	return domain.MessagePayload{
		ID: id, Type: "text", Body: "authenticated content", ProtocolVersion: protocol.Version,
		DeviceID: a.e.security.Identity.ID, TargetDeviceID: b.e.security.Identity.ID,
		TCPPort: a.e.store.GetSelfPeer().TCPPort,
	}
}

func writeDirectFrame(t *testing.T, conn net.Conn, frame domain.MessagePayload) {
	t.Helper()
	// Do not use EncodeFrame: it intentionally normalizes the version.
	data, err := json.Marshal(frame)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = conn.Write(append(data, '\n')); err != nil {
		t.Fatal(err)
	}
}

func requireDirectRefusal(t *testing.T, conn net.Conn) {
	t.Helper()
	var received [512]byte
	n, err := conn.Read(received[:])
	var timeout net.Error
	if n != 0 || err == nil || errors.As(err, &timeout) && timeout.Timeout() {
		t.Fatalf("expected an active refusal, not an ACK or timeout: bytes=%d error=%v", n, err)
	}
}

func TestDirectFramesBindAuthenticatedSenderRecipientAndVersion(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	for _, scenario := range []string{"wrong-sender", "wrong-recipient", "missing-version", "old-version", "future-version"} {
		t.Run(scenario, func(t *testing.T) {
			conn := directSocket(t, a, b)
			frame := directFrame(a, b, scenario)
			switch scenario {
			case "wrong-sender":
				frame.DeviceID = b.e.security.Identity.ID
			case "wrong-recipient":
				frame.TargetDeviceID = a.e.security.Identity.ID
			case "missing-version":
				frame.ProtocolVersion = 0
			case "old-version":
				frame.ProtocolVersion = protocol.Version - 1
			case "future-version":
				frame.ProtocolVersion = protocol.Version + 1
			}
			writeDirectFrame(t, conn, frame)
			requireDirectRefusal(t, conn)
			if len(b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)) != 0 {
				t.Fatal("rejected frame changed history")
			}
		})
	}
	conn := directSocket(t, a, b)
	frame := directFrame(a, b, "actual-sender")
	frame.From, frame.SenderPeerID, frame.AdvertisedIP = "Pretend sender", "192.0.2.55:9999", "192.0.2.55"
	data, _ := json.Marshal(frame)
	data = append(data[:len(data)-1], []byte(`,"AuthenticatedDeviceID":"forged","AuthenticatedConversation":"192.0.2.55:9999"}`)...)
	if _, err := conn.Write(append(data, '\n')); err != nil {
		t.Fatal(err)
	}
	ack, err := protocol.ReadFrame(bufio.NewReader(conn))
	if err != nil || protocol.ValidateACK(ack, frame.ID, "DELIVERED") != nil {
		t.Fatalf("valid authenticated frame failed: %s %v", ack, err)
	}
	history := b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)
	if len(history) != 1 || history[0].DeviceID != a.e.security.Identity.ID || history[0].SenderPeerID != a.e.store.GetSelfPeer().ID || len(b.e.store.GetMessages("192.0.2.55:9999")) != 0 {
		t.Fatal("untrusted display/JSON fields redirected the authenticated conversation")
	}
	frame.Body = "duplicate must not replace original"
	writeDirectFrame(t, conn, frame)
	ack, err = protocol.ReadFrame(bufio.NewReader(conn))
	if err != nil || protocol.ValidateACK(ack, frame.ID, "DELIVERED") != nil {
		t.Fatal("legitimate duplicate retry was not re-acknowledged")
	}
	if history = b.e.store.GetMessages(a.e.store.GetSelfPeer().ID); len(history) != 1 || history[0].Body != "authenticated content" {
		t.Fatal("duplicate delivery replaced or duplicated stored content")
	}
}

func TestAuthenticatedFileRejectsWrongChecksumAndTruncation(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	completed := make(chan error, 1)
	b.e.network.Files = observedAttachmentStore{AttachmentRepository: b.e.store, completed: completed}
	content := []byte("original private attachment\x00\xff")
	sum := sha256.Sum256(content)
	for _, scenario := range []string{"checksum", "truncated"} {
		t.Run(scenario, func(t *testing.T) {
			conn := directSocket(t, a, b)
			frame := directFrame(a, b, "bad-file-"+scenario)
			frame.Type, frame.Body = "PROBE", domain.FileOffer
			frame.FileAttachment = &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "private.bin", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}
			writeDirectFrame(t, conn, frame)
			ack, err := protocol.ReadFrame(bufio.NewReader(conn))
			if err != nil || protocol.ValidateACK(ack, frame.ID, "READY") != nil {
				t.Fatalf("file offer failed: %s %v", ack, err)
			}
			payload := bytes.Clone(content)
			if scenario == "checksum" {
				payload[0] ^= 1
			} else {
				payload = payload[:len(payload)-1]
			}
			if _, err = conn.Write(payload); err != nil {
				t.Fatal(err)
			}
			if scenario == "truncated" {
				// Close this fixture session rather than waiting for the receive timeout.
				_ = conn.Close()
			} else {
				requireDirectRefusal(t, conn)
			}
			select {
			case receiveErr := <-completed:
				if receiveErr == nil {
					t.Fatal("invalid transfer completed without an integrity/length error")
				}
			case <-time.After(2 * time.Second):
				t.Fatal("invalid transfer did not finish cleanup after socket closure")
			}
			if len(b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)) != 0 {
				t.Fatal("invalid attachment was inserted into history")
			}
			if _, file, openErr := b.e.store.OpenAttachment(frame.FileAttachment.ID); openErr == nil {
				_ = file.Close()
				t.Fatal("invalid attachment became available for download")
			}
			for _, pattern := range []string{".incoming-*", ".metadata-*"} {
				matches, globErr := filepath.Glob(filepath.Join(b.e.cfg.DataDir, "attachments", pattern))
				if globErr != nil || len(matches) != 0 {
					t.Fatalf("failed transfer left temporary files: %v %v", matches, globErr)
				}
			}
		})
	}
	// A valid transfer still works after rejected fixture sessions.
	meta := domain.FileAttachment{ID: strings.Repeat("b", 32), Name: "valid.bin", Size: int64(len(content)), SHA256: hex.EncodeToString(sum[:])}
	saved, err := a.e.store.SaveAttachment(meta, bytes.NewReader(content))
	if err != nil {
		t.Fatal(err)
	}
	if _, err = a.e.messages.SendAttachment("good-file", b.e.store.GetSelfPeer().ID, saved); err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool { return len(b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)) == 1 })
	_, file, err := b.e.store.OpenAttachment(meta.ID)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	got, err := io.ReadAll(file)
	if err != nil || !bytes.Equal(got, content) {
		t.Fatalf("valid transfer failed integrity: %v", err)
	}
}

// Observe the existing receiver completion, so a closed client alone cannot
// make the negative assertions pass before the backend has processed the file.
type observedAttachmentStore struct {
	domain.AttachmentRepository
	completed chan<- error
}

func (s observedAttachmentStore) SaveAttachment(meta domain.FileAttachment, source io.Reader) (domain.FileAttachment, error) {
	saved, err := s.AttachmentRepository.SaveAttachment(meta, source)
	s.completed <- err
	return saved, err
}

func TestClearRequestScopeAndDuplicateWithinLiveReceiver(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	actor, unrelated := a.e.store.GetSelfPeer().ID, "192.0.2.88:9001"
	for _, target := range []string{actor, unrelated} {
		b.e.store.AddMessage(target, &domain.MessagePayload{ID: "before-clear", Type: "text", Body: "keep correct scope"})
	}
	conn := directSocket(t, a, b)
	frame := directFrame(a, b, "one-clear-action")
	frame.Type, frame.SenderPeerID = "CLEAR_CHAT", unrelated
	reader := bufio.NewReader(conn)
	send := func() {
		writeDirectFrame(t, conn, frame)
		ack, err := protocol.ReadFrame(reader)
		if err != nil || protocol.ValidateACK(ack, frame.ID, "OK") != nil {
			t.Fatalf("clear acknowledgement failed: %s %v", ack, err)
		}
	}
	send()
	if len(b.e.store.GetMessages(actor)) != 0 || len(b.e.store.GetMessages(unrelated)) != 1 {
		t.Fatal("clear escaped the authenticated actor's conversation")
	}
	b.e.store.AddMessage(actor, &domain.MessagePayload{ID: "after-clear", Type: "text", Body: "new content"})
	send()
	if history := b.e.store.GetMessages(actor); len(history) != 1 || history[0].ID != "after-clear" {
		t.Fatal("duplicate clear erased later content within the live cache")
	}
	// This verifies only the live duplicate cache. Persistence across restart
	// or eviction requires a reviewed durable-control design (see S03 review).
}
