package domain

// Profile represents local station profile
type Profile struct {
	DeviceID         string `json:"deviceId,omitempty"`
	DisplayName      string `json:"displayName"`
	Hostname         string `json:"hostname"`
	IPAddress        string `json:"ipAddress"`
	TCPPort          int    `json:"tcpPort"`
	AutoDetectedIP   string `json:"autoDetectedIp"`
	ManualIPOverride string `json:"manualIpOverride"`
}

func (p Profile) ActiveIP() string {
	if p.ManualIPOverride != "" {
		return p.ManualIPOverride
	}
	if p.AutoDetectedIP != "" && p.AutoDetectedIP != "127.0.0.1" {
		return p.AutoDetectedIP
	}
	return p.IPAddress
}
