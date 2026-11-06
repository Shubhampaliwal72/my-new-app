package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strconv"
)

func (t *Service) SendGroupAttachment(group, id string, file domain.FileAttachment) (domain.GroupMessage, error) {
	if err := file.Validate(); err != nil {
		return domain.GroupMessage{}, err
	}
	return t.SendGroupMessage(group, domain.GroupSendRequest{ID: id, Body: file.Name, FileAttachment: &file})
}

// Use the existing group membership checks before accepting any file bytes.
// This is routing validation, not cryptographic device authentication.
func (t *Service) ValidateGroupAttachment(wire domain.MessagePayload, remoteIP string) error {
	e := wire.GroupEnvelope
	if t.Groups == nil || e == nil || e.Kind != "message" || e.Message == nil || wire.FileAttachment == nil {
		return fmt.Errorf("invalid group file offer")
	}
	g, ok := t.Groups.GetGroupRecord(e.GroupID)
	if ok && (domain.GroupState(g) != "active" || g.Hidden || e.Revision != g.Group.Revision) {
		return fmt.Errorf("group is inactive or its membership changed")
	}
	if !ok || g.SelfID != e.RecipientID || e.ActorID == g.SelfID || t.Security == nil && !t.groupSenderMatches(e.ActorID, net.JoinHostPort(remoteIP, strconv.Itoa(wire.TCPPort))) {
		return fmt.Errorf("file is not addressed to a known group member")
	}
	if t.Security != nil {
		if g.PendingApproval {
			return fmt.Errorf("group invitation needs local approval")
		}
		if err := t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID); err != nil {
			return err
		}
	}
	member := false
	for _, m := range g.Group.Members {
		member = member || m.ID == e.ActorID
	}
	m := e.Message
	if !member || m.SenderID != e.ActorID || m.GroupID != e.GroupID || !validGroupMessageID(m.ID) || !validGroupText(m.Body, 20000) || !validGroupText(m.SenderName, 120) || m.Timestamp < 1 || m.FileAttachment == nil || *m.FileAttachment != *wire.FileAttachment {
		return fmt.Errorf("invalid group file metadata")
	}
	return wire.FileAttachment.Validate()
}
