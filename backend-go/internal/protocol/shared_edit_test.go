package protocol

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
	"testing"
)

func TestSharedPrivateProvenanceNeverEntersBaseFrames(t *testing.T) {
	o := &domain.EditOriginal{Author: "private-verified-author", Body: "private original provenance"}
	message := domain.MessagePayload{ID: "m", Type: "text", Body: "wire text", EditOrigin: &domain.EditOrigin{Version: 1, Nonce: strings.Repeat("a", 32)}, EditProvenance: o, GroupEnvelope: &domain.GroupEnvelope{Message: &domain.GroupMessage{ID: "g", Body: "group text", EditProvenance: o}}}
	for _, value := range []interface{}{message, &message} {
		raw, e := EncodeFrame(value)
		if e != nil {
			t.Fatal(e)
		}
		if strings.Contains(string(raw), "editProvenance") || strings.Contains(string(raw), "private original") {
			t.Fatal("private provenance entered base wire")
		}
		decoded, e := DecodeFrame(raw)
		if e != nil || !domain.ValidEditOrigin(decoded.EditOrigin) || decoded.Body != "wire text" {
			t.Fatal("wire extension damaged text")
		}
	}
	if message.EditProvenance == nil || message.GroupEnvelope.Message.EditProvenance == nil {
		t.Fatal("wire encoding mutated saved history")
	}
}
