package domain

// MessagePayload represents a 1-to-1 message or receipt
type MessagePayload struct {
	DeleteOrigin              *EditOrigin     `json:"deleteOrigin,omitempty"`
	DeleteProvenance          *DeleteOriginal `json:"deleteProvenance,omitempty"`
	WithdrawalKey             string          `json:"withdrawalKey,omitempty"`
	EditOrigin                *EditOrigin     `json:"editOrigin,omitempty"`
	EditProvenance            *EditOriginal   `json:"editProvenance,omitempty"`
	HistoryInstance           string          `json:"historyInstance,omitempty"`
	PairingID                 string          `json:"pairingId,omitempty"`
	DeviceID                  string          `json:"deviceId,omitempty"`
	TargetDeviceID            string          `json:"targetDeviceId,omitempty"`
	AuthenticatedDeviceID     string          `json:"-"`
	AuthenticatedConversation string          `json:"-"`
	DeletedAt                 int64           `json:"deletedAt,omitempty"`
	ReplyToMessageID          string          `json:"replyToMessageId,omitempty"`
	EditedAt                  int64           `json:"editedAt,omitempty"`
	GroupEnvelope             *GroupEnvelope  `json:"groupEnvelope,omitempty"`
	TransferID                string          `json:"transferId,omitempty"`
	TransferOccurrence        string          `json:"transferOccurrence,omitempty"`
	GroupID                   string          `json:"groupId,omitempty"`
	GroupName                 string          `json:"groupName,omitempty"`
	FileAttachment            *FileAttachment `json:"fileAttachment,omitempty"`
	ProtocolVersion           int             `json:"protocolVersion,omitempty"`
	TypingCounter             uint64          `json:"typingCounter,omitempty"`
	DiagnosticID              string          `json:"diagnosticId,omitempty"`
	ID                        string          `json:"id"`
	Seq                       uint64          `json:"seq,omitempty"`
	LocalReceiveTimestamp     int64           `json:"localReceiveTimestamp,omitempty"`
	Type                      string          `json:"type"` // text, READ_RECEIPT
	From                      string          `json:"from"`
	SenderPeerID              string          `json:"senderPeerId,omitempty"`
	To                        string          `json:"to"`
	TargetPeerID              string          `json:"targetPeerId,omitempty"`
	Body                      string          `json:"body"`
	Timestamp                 int64           `json:"timestamp"`
	CreatedAt                 int64           `json:"createdAt,omitempty"`
	NextRetryTime             int64           `json:"nextRetryTime,omitempty"`
	AttemptCount              int             `json:"attemptCount,omitempty"`
	Outgoing                  bool            `json:"outgoing"`
	Status                    string          `json:"status"` // SENDING, SENT, DELIVERED, READ, FAILED
	ErrorMessage              string          `json:"errorMessage,omitempty"`
	ErrorCode                 string          `json:"errorCode,omitempty"`
	Transport                 string          `json:"transport,omitempty"` // TCP or UDP
	AdvertisedIP              string          `json:"advertisedIp,omitempty"`
	DisplayName               string          `json:"displayName,omitempty"`
	TCPPort                   int             `json:"tcpPort,omitempty"`
}
