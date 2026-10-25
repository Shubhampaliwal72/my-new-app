package domain

import "strings"

// Transport commands never become conversation messages or persistent outbox rows.
func IsConversationMessage(m *MessagePayload) bool {
	if m == nil {
		return false
	}
	switch strings.ToUpper(strings.TrimSpace(m.Type)) {
	case "CLEAR_CHAT", "TYPING", "PING", "PONG", "PROBE", "ACK", "READ_RECEIPT":
		return false
	default:
		return true
	}
}
