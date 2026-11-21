package domain

type GroupMessage struct {
	Kind             string            `json:"kind,omitempty"`
	DeleteOrigin     *EditOrigin       `json:"deleteOrigin,omitempty"`
	DeleteProvenance *DeleteOriginal   `json:"deleteProvenance,omitempty"`
	WithdrawalKey    string            `json:"withdrawalKey,omitempty"`
	EditOrigin       *EditOrigin       `json:"editOrigin,omitempty"`
	EditProvenance   *EditOriginal     `json:"editProvenance,omitempty"`
	FileAttachment   *FileAttachment   `json:"fileAttachment,omitempty"`
	ReplyToMessageID string            `json:"replyToMessageId,omitempty"`
	EditedAt         int64             `json:"editedAt,omitempty"`
	ID               string            `json:"id"`
	GroupID          string            `json:"groupId"`
	SenderID         string            `json:"senderId"`
	SenderName       string            `json:"senderName"`
	Body             string            `json:"body"`
	Timestamp        int64             `json:"timestamp"`
	Outgoing         bool              `json:"outgoing"`
	Read             bool              `json:"read"`
	Status           string            `json:"status"`
	Deliveries       map[string]string `json:"deliveries,omitempty"`
}

type GroupSendRequest struct {
	FileAttachment   *FileAttachment `json:"-"`
	ReplyToMessageID string          `json:"replyToMessageId,omitempty"`
	Kind             string          `json:"kind,omitempty"`
	ID               string          `json:"id"`
	Body             string          `json:"body"`
}
