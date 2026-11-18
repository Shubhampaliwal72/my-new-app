package domain

import (
	"errors"
	"fmt"
	"strings"
	"testing"
)

func TestConnectionGuidancePreservesCausesAndSecurityPriority(t *testing.T) {
	root := errors.New("test handshake failure")
	for _, code := range []string{"CONNECTION_UNAVAILABLE", "SECURE_CONNECTION_FAILED", "PAIRING_UNCONFIRMED", "PROTOCOL_UNCONFIRMED"} {
		err := fmt.Errorf("attempt: %w", ConnectionFailure{Code: code, Reason: "local evidence", Cause: root})
		if DeliveryErrorCode(err) != code || !errors.Is(err, root) || !strings.Contains(err.Error(), root.Error()) || !strings.Contains(ConnectionGuidance(code), "Retry") {
			t.Fatal("category, cause or actionable guidance lost", code, err)
		}
	}
	for _, code := range []string{"DEVICE_KEY_CHANGED", "DEVICE_BLOCKED", "PAIRING_REQUIRED"} {
		err := ConnectionFailure{Code: "SECURE_CONNECTION_FAILED", Cause: SecurityError{Code: code, Reason: "security refusal"}}
		if DeliveryErrorCode(err) != code {
			t.Fatal("transport wrapper hid security refusal", code)
		}
		var denied SecurityError
		if !errors.As(err, &denied) || ConnectionGuidance(code) != "" {
			t.Fatal("changed security policy or misclassified a trust failure")
		}
	}
	if DeliveryErrorCode(root) != "" || ConnectionGuidance("FUTURE_UNKNOWN") != "" {
		t.Fatal("unknown failures guessed a capability")
	}
	if DeliveryErrorCode(FileUnsupportedError{}) != "FILE_PROTOCOL_UNCONFIRMED" || strings.Contains((FileUnsupportedError{}).Error(), "needs the updated app") {
		t.Fatal("invalid READY still asserts an outdated version")
	}
}
