package domain

import "errors"

// ConnectionFailure is local diagnostic evidence, never a peer capability or
// trust claim. It does not change whether delivery is retried or admitted.
type ConnectionFailure struct {
	Code, Reason string
	Cause        error
}

func (e ConnectionFailure) Error() string {
	if e.Cause != nil {
		return e.Reason + ": " + e.Cause.Error()
	}
	return e.Reason
}
func (e ConnectionFailure) Unwrap() error { return e.Cause }

func DeliveryErrorCode(err error) string {
	// A transport wrapper must never turn a changed/blocked key into an update
	// suggestion. Security decisions still use SecurityError, not these codes.
	if code := SecurityErrorCode(err); code != "" {
		return code
	}
	var failure ConnectionFailure
	if errors.As(err, &failure) {
		return failure.Code
	}
	var unsupported FileUnsupportedError
	if errors.As(err, &unsupported) {
		return "FILE_PROTOCOL_UNCONFIRMED"
	}
	return ""
}

func ConnectionGuidance(code string) string {
	switch code {
	case "CONNECTION_UNAVAILABLE":
		return "Could not reach this PC. Check that Lymora is open on both PCs and the local network allows the connection, then choose Retry."
	case "SECURE_CONNECTION_FAILED":
		return "A secure connection was not established. Check that both PCs use compatible updated Lymora builds and review pairing on both PCs, then choose Retry."
	case "PAIRING_UNCONFIRMED":
		return "The other PC did not confirm the paired connection. Review pairing on both PCs, then choose Retry."
	case "PROTOCOL_UNCONFIRMED":
		return "Delivery was not confirmed because the acknowledgement was invalid or incompatible. Check for compatible updated Lymora builds on both PCs, then choose Retry."
	case "FILE_PROTOCOL_UNCONFIRMED":
		return "The other PC did not confirm file readiness. Check for compatible updated Lymora builds on both PCs, then choose Retry. No file content was sent."
	case "FILE_PROTOCOL_UNSUPPORTED":
		return "The paired PC does not support resumable file transfers. You can explicitly choose Send from beginning to use the existing authenticated whole-file transfer."
	}
	return ""
}
