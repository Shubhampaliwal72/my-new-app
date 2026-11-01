package domain

import "errors"

// Security policy failures require a user action, never automatic network retry.
type SecurityError struct{ Reason, Code string }

func (e SecurityError) Error() string { return e.Reason }

func SecurityErrorCode(err error) string {
	var denied SecurityError
	if errors.As(err, &denied) {
		return denied.Code
	}
	return ""
}
