package domain

// InboundFileTransfer is local UI state for a currently active attachment
// receive. It is never serialized onto the LAN protocol.
type InboundFileTransfer struct {
	ID             string `json:"id"`
	MessageID      string `json:"messageId"`
	ConversationID string `json:"conversationId"`
	SenderName     string `json:"senderName"`
	FileName       string `json:"fileName"`
	ReceivedBytes  int64  `json:"receivedBytes"`
	TotalBytes     int64  `json:"totalBytes"`
}
