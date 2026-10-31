package domain

// Security policy failures require a user action, never automatic network retry.
type SecurityError struct{ Reason string }

func (e SecurityError) Error() string { return e.Reason }
