package main

import (
	"bufio"
	"encoding/json"
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
)

func TestUnknownFileAndGroupOffersNeverAcknowledgeDataReadiness(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	for _, body := range []string{"LYMORA_FILE_V999", "LYMORA_GROUP_FILE_V999", "LYMORA_GROUP_V999"} {
		t.Run(body, func(t *testing.T) {
			conn := directSocket(t, a, b)
			defer conn.Close()
			frame := directFrame(a, b, body)
			frame.Type, frame.Body = "PROBE", body
			frame.FileAttachment = &domain.FileAttachment{ID: strings.Repeat("a", 32), Name: "future.txt", Size: 4, SHA256: strings.Repeat("b", 64)}
			frame.GroupEnvelope = &domain.GroupEnvelope{GroupID: strings.Repeat("c", 32), Kind: "invite"}
			writeDirectFrame(t, conn, frame)
			data, err := protocol.ReadFrame(bufio.NewReader(conn))
			if err != nil {
				t.Fatal("fixture failed to return its existing generic probe reply", err)
			}
			var reply domain.MessagePayload
			if json.Unmarshal(data, &reply) != nil || reply.Type != "PONG" || protocol.ValidateACK(data, frame.ID, "READY") == nil {
				t.Fatal("future offer was advertised as supported", string(data))
			}
			if len(b.e.store.GetMessages(a.e.store.GetSelfPeer().ID)) != 0 || len(b.e.store.ListGroupRecords()) != 0 {
				t.Fatal("unsupported offer changed message or group history")
			}
			if _, file, err := b.e.store.OpenAttachment(frame.FileAttachment.ID); err == nil {
				file.Close()
				t.Fatal("unsupported offer stored attachment content")
			}
		})
	}
}
