package domain

type ManualPeerRequest struct {
	IPAddress   string `json:"ipAddress"`
	TCPPort     int    `json:"tcpPort"`
	DisplayName string `json:"displayName"`
}
