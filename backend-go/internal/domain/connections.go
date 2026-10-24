package domain

type ConnectionPoolStats struct {
	PeerID            string `json:"peerId"`
	TargetAddr        string `json:"targetAddr"`
	AgeSeconds        int64  `json:"ageSeconds"`
	IdleSeconds       int64  `json:"idleSeconds"`
	LastHeartbeatTime string `json:"lastHeartbeatTime"`
	MissedPings       int    `json:"missedPings"`
	RoundTripMs       int64  `json:"roundTripMs"`
	Status            string `json:"status"`
}
