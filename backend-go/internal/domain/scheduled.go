package domain

type ScheduledMessage struct {
	PairingID      string `json:"pairingId,omitempty"`
	TargetDeviceID string `json:"targetDeviceId,omitempty"`
	ID             string `json:"id"`
	Target         string `json:"target"`
	Body           string `json:"body"`
	DueAt          int64  `json:"dueAt"`
	Timezone       string `json:"timezone"`
	Status         string `json:"status"`
	CreatedAt      int64  `json:"createdAt"`
	UpdatedAt      int64  `json:"updatedAt"`
	LastError      string `json:"lastError,omitempty"`
	NextAttempt    int64  `json:"nextAttempt,omitempty"`
}
type ScheduleRepository interface {
	ListScheduled() []ScheduledMessage
	PutScheduled(ScheduledMessage) error
}
