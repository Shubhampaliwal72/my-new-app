package domain

type ClientObservation struct {
	EventID    string  `json:"eventId"`
	Source     string  `json:"source"`
	Stage      string  `json:"stage"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}
