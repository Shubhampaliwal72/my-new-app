package domain

// SendMessageRequest is incoming REST payload for sending messages
type SendMessageRequest struct {
	ReplyToMessageID  string  `json:"replyToMessageId,omitempty"`
	DiagnosticID      string  `json:"diagnosticId,omitempty"`
	UISendToRequestMs float64 `json:"uiSendToRequestMs,omitempty"`
	ID                string  `json:"id,omitempty"`
	TargetPeerID      string  `json:"targetPeerId"`
	Body              string  `json:"body"`
	Type              string  `json:"type"`
}
