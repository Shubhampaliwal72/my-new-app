package domain

// Peer represents a discovered LAN node
type Peer struct {
	NameIsFallback   bool     `json:"nameIsFallback,omitempty"`
	SecurityProtocol int      `json:"securityProtocol,omitempty"`
	DeviceID         string   `json:"deviceId,omitempty"`
	Aliases          []string `json:"aliases,omitempty"`
	ID               string   `json:"id"`
	DisplayName      string   `json:"displayName"`
	IPAddress        string   `json:"ipAddress"`
	TCPPort          int      `json:"tcpPort"`
	Status           string   `json:"status"` // ONLINE, OFFLINE
	LastSeenEpochMs  int64    `json:"lastSeenEpochMs"`
	Hostname         string   `json:"hostname,omitempty"`
	AutoDetectedIP   string   `json:"autoDetectedIp,omitempty"`
	ManualIPOverride string   `json:"manualIpOverride,omitempty"`
}
