package domain

// Profile represents local station profile
type Profile struct {
	DisplayName      string `json:"displayName"`
	Hostname         string `json:"hostname"`
	IPAddress        string `json:"ipAddress"`
	TCPPort          int    `json:"tcpPort"`
	AutoDetectedIP   string `json:"autoDetectedIp"`
	ManualIPOverride string `json:"manualIpOverride"`
}
