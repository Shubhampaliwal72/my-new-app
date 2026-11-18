package protocol

import (
	"bytes"
	"encoding/json"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestACKCompatibilityRequiresExactVersionTypeIDAndStatus(t *testing.T) {
	for _, version := range []int{0, Version - 1, Version, Version + 1, 999} {
		for _, kind := range []string{"ACK", "PONG", "FUTURE"} {
			for _, id := range []string{"expected", "other"} {
				for _, status := range []string{"READY", "DELIVERED", "OK"} {
					data, _ := json.Marshal(Acknowledgement{version, kind, id, status})
					err := ValidateACK(data, "expected", "DELIVERED")
					valid := version == Version && kind == "ACK" && id == "expected" && status == "DELIVERED"
					if (err == nil) != valid || !valid && domain.DeliveryErrorCode(err) != "PROTOCOL_UNCONFIRMED" {
						t.Fatalf("incorrect admission/guidance for %s: %v", data, err)
					}
				}
			}
		}
	}
	for _, data := range []string{`{broken`, `null`, `{"status":"DELIVERED"}`} {
		if domain.DeliveryErrorCode(ValidateACK([]byte(data), "expected", "DELIVERED")) != "PROTOCOL_UNCONFIRMED" {
			t.Fatal("malformed/legacy ACK lost refusal", data)
		}
	}
}

func TestRetryDiagnosticsStayLocalAndDoNotMutateStoredMessage(t *testing.T) {
	m := domain.MessagePayload{ID: "same-id", Body: "keep content", HistoryInstance: "local-instance", ErrorCode: "SECURE_CONNECTION_FAILED", ErrorMessage: "local diagnostic"}
	for _, input := range []interface{}{m, &m} {
		data, err := EncodeFrame(input)
		if err != nil {
			t.Fatal(err)
		}
		if bytes.Contains(data, []byte("errorCode")) || bytes.Contains(data, []byte("errorMessage")) || bytes.Contains(data, []byte("local-instance")) {
			t.Fatal("retry transmitted local-only diagnostics", string(data))
		}
		var wire domain.MessagePayload
		if json.Unmarshal(data, &wire) != nil || wire.ID != m.ID || wire.Body != m.Body || wire.ProtocolVersion != Version {
			t.Fatal("local diagnostic stripping changed the application frame", string(data))
		}
		if m.ErrorCode != "SECURE_CONNECTION_FAILED" || m.ErrorMessage != "local diagnostic" || m.HistoryInstance != "local-instance" {
			t.Fatal("wire encoding erased stored diagnostics", m)
		}
	}
}
