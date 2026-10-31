package protocol

import (
	"github.com/yourname/messenger-backend/internal/domain"
)

// PresencePacket represents a UDP discovery broadcast packet or direct datagram
type PresencePacket struct {
	DeviceID        string                 `json:"deviceId,omitempty"`
	ProtocolVersion int                    `json:"protocolVersion,omitempty"`
	DiagnosticID    string                 `json:"diagnosticId,omitempty"`
	ID              string                 `json:"id"`
	DisplayName     string                 `json:"displayName"`
	TCPPort         int                    `json:"tcpPort"`
	Status          string                 `json:"status"`
	Hostname        string                 `json:"hostname"`
	AdvertisedIP    string                 `json:"advertisedIp"`
	Type            string                 `json:"type,omitempty"` // PING, PONG, LEAVING, MESSAGE, ACK, TYPING
	Message         *domain.MessagePayload `json:"message,omitempty"`
	Body            string                 `json:"body,omitempty"`
	TargetPeerID    string                 `json:"targetPeerId,omitempty"`
}
