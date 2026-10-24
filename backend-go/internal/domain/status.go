package domain

// MessageStatus remains a string alias so existing DTO assignments and JSON stay identical.
type MessageStatus = string

const (
	Sending   = "SENDING"
	Pending   = "PENDING"
	Sent      = "SENT"
	Delivered = "DELIVERED"
	Read      = "READ"
	Failed    = "FAILED"
	Online    = "ONLINE"
	Offline   = "OFFLINE"
)

func CanTransition(current, next MessageStatus) bool {
	if current == "" {
		return true
	}
	if next == "" {
		return false
	}
	if current == next {
		return true
	}
	if next == Failed {
		return current == Sending || current == Sent
	}
	if current == Failed {
		return next == Sending || next == Delivered || next == Read
	}
	return statusPriority(next) >= statusPriority(current)
}

func statusPriority(status MessageStatus) int {
	switch status {
	case Sending:
		return 1
	case Sent:
		return 2
	case Delivered:
		return 3
	case Read:
		return 4
	default:
		return 0
	}
}

func IsPending(status MessageStatus) bool { return status == Sending || status == Pending }
func IsOnline(status string) bool         { return status == Online }
func IsRead(status MessageStatus) bool    { return status == Read }

// Error is an immutable sentinel; services may wrap it without a mutable package variable.
type Error string

func (e Error) Error() string { return string(e) }

const ErrPeerNotFound Error = "peer not found"
const ErrConnectionClosed Error = "connection is closed"

func IsOffline(status string) bool        { return status == Offline }
func HasStatus(status MessageStatus) bool { return status != "" }
