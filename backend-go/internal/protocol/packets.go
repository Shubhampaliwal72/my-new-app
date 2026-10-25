package protocol

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"strings"
)

func presence(self *domain.Peer, instanceID, kind string) PresencePacket {
	return PresencePacket{ProtocolVersion: Version, ID: instanceID, DisplayName: self.DisplayName, TCPPort: self.TCPPort, Status: "ONLINE", Hostname: self.Hostname, AdvertisedIP: self.IPAddress, Type: kind}
}
func BroadcastPresence(self *domain.Peer, instanceID, kind string) PresencePacket {
	packet := presence(self, instanceID, kind)
	if kind == "BYE" || kind == "LEAVING" {
		packet.Status = "OFFLINE"
	}
	return packet
}
func DirectPresence(self *domain.Peer, instanceID, kind string) PresencePacket {
	packet := presence(self, instanceID, kind)
	// Departures use the same status for direct and broadcast packets.
	if kind == "BYE" || kind == "LEAVING" {
		packet.Status = "OFFLINE"
	}
	return packet
}
func TypingPresence(self *domain.Peer, instanceID, target string, typing bool, diagnosticID string) PresencePacket {
	packet := presence(self, instanceID, "TYPING")
	packet.DiagnosticID = diagnosticID
	packet.TargetPeerID = target
	packet.Body = "false"
	if typing {
		packet.Body = "true"
	}
	return packet
}
func NormalizePresenceType(packet PresencePacket) string {
	kind := strings.ToUpper(strings.TrimSpace(packet.Type))
	status := strings.ToUpper(strings.TrimSpace(packet.Status))
	if kind == "TYPING" {
		return "TYPING"
	}
	if kind == "REPLY" || kind == "PONG" || kind == "ACK" {
		return "REPLY"
	}
	if kind == "BYE" || kind == "LEAVING" || status == "OFFLINE" {
		return "BYE"
	}
	return "HELLO"
}
