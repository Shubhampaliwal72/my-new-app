package security

import (
	"errors"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestOnlyExplicitTLSNoApplicationProtocolOffersWholeFileMode(t *testing.T) {
	unsupported := protocolHandshakeFailure(FileProtocol, errors.New("remote error: tls: no application protocol"))
	if domain.DeliveryErrorCode(unsupported) != "FILE_PROTOCOL_UNSUPPORTED" {
		t.Fatalf("old peer should be recognized as lacking the resumable ALPN: %v", unsupported)
	}
	for _, err := range []error{
		errors.New("i/o timeout"),
		errors.New("remote error: tls: bad certificate"),
	} {
		if code := domain.DeliveryErrorCode(protocolHandshakeFailure(FileProtocol, err)); code == "FILE_PROTOCOL_UNSUPPORTED" {
			t.Fatalf("generic secure failure %q incorrectly offered compatibility mode", err)
		}
	}
	if code := domain.DeliveryErrorCode(protocolHandshakeFailure(DataProtocol, errors.New("tls: no application protocol"))); code == "FILE_PROTOCOL_UNSUPPORTED" {
		t.Fatal("non-file protocol mismatch incorrectly offered compatibility mode")
	}
}
