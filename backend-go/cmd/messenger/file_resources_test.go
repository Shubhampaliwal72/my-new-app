package main

import (
	"bufio"
	"crypto/sha256"
	"encoding/hex"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func TestAuthenticatedFileBudgetsRefuseBeforeReadyAndRecover(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	sum := sha256.Sum256([]byte("data"))
	offer := func(id string) domain.MessagePayload {
		m := directFrame(a, b, id)
		m.Type = "PROBE"
		m.Body = domain.FileOffer
		m.FileAttachment = &domain.FileAttachment{ID: strings.Repeat("d", 32), Name: "test.txt", Size: 4, SHA256: hex.EncodeToString(sum[:])}
		return m
	}
	first := directSocket(t, a, b)
	writeDirectFrame(t, first, offer("held-file"))
	ack, err := protocol.ReadFrame(bufio.NewReader(first))
	if err != nil || protocol.ValidateACK(ack, "held-file", "READY") != nil {
		t.Fatalf("first offer refused %s %v", ack, err)
	}
	second := directSocket(t, a, b)
	frame := offer("concurrent-file")
	frame.From = "different name"
	frame.AuthenticatedDeviceID = "forged"
	writeDirectFrame(t, second, frame)
	requireDirectRefusal(t, second)
	if len(b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)) != 0 {
		t.Fatal("quota refusal changed history")
	}
	// File admission must not block ordinary authenticated messages.
	text := directSocket(t, a, b)
	m := directFrame(a, b, "ordinary-text")
	writeDirectFrame(t, text, m)
	ack, err = protocol.ReadFrame(bufio.NewReader(text))
	if err != nil || protocol.ValidateACK(ack, m.ID, "DELIVERED") != nil {
		t.Fatal("file quota blocked ordinary messages", err)
	}
	first.Close()
	secureWait(t, func() bool {
		job, err := b.e.store.BeginFileJob(a.e.security.Identity.ID)
		if err == nil {
			job.Close()
			return true
		}
		return false
	})
	// Force only the owned fixture's disk query; no actual disk or user files touched.
	b.e.store.Options.FileSpace = func(string) (string, uint64, error) { return "test-volume", domain.FileDiskReserve + 1, nil }
	low := directSocket(t, a, b)
	writeDirectFrame(t, low, offer("low-disk"))
	requireDirectRefusal(t, low)
	b.e.store.Options.FileSpace = nil
	valid := directSocket(t, a, b)
	writeDirectFrame(t, valid, offer("after-recovery"))
	reader := bufio.NewReader(valid)
	ack, err = protocol.ReadFrame(reader)
	if err != nil || protocol.ValidateACK(ack, "after-recovery", "READY") != nil {
		t.Fatal("admission did not recover", err)
	}
	valid.Write([]byte("data"))
	ack, err = protocol.ReadFrame(reader)
	if err != nil || protocol.ValidateACK(ack, "after-recovery", "DELIVERED") != nil {
		t.Fatal("valid file after recovery failed", err)
	}
}
