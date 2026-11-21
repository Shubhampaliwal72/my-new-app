package messaging

import (
	"encoding/hex"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"reflect"
	"strconv"
)

func validateGroupDefinition(group domain.Group) error {
	id, err := hex.DecodeString(group.ID)
	if err != nil || len(id) != 16 || !validGroupText(group.Name, 80) || len(group.Members) < 1 || len(group.Members) > domain.MaxGroupMembers {
		return fmt.Errorf("invalid group definition")
	}
	seen := make(map[string]bool)
	for _, member := range group.Members {
		host, port, err := net.SplitHostPort(member.ID)
		n, _ := strconv.Atoi(port)
		if err != nil || net.ParseIP(host) == nil || n < 1 || n > 65535 || seen[member.ID] || !validGroupText(member.DisplayName, 120) {
			return fmt.Errorf("invalid group member")
		}
		seen[member.ID] = true
	}
	if !seen[group.OwnerID] {
		return fmt.Errorf("group creator is not a member")
	}
	return nil
}
func (t *Service) groupSenderMatches(actor, remote string) bool {
	if actor == remote {
		return true
	}
	if peer, ok := t.Store.View().PeerRegistry.Lookup(actor); ok {
		if peer.ID == remote {
			return true
		}
		for _, alias := range peer.Aliases {
			if alias == remote {
				return true
			}
		}
	}
	return false
}
func (t *Service) ReceiveGroupEnvelope(wire domain.MessagePayload, remoteIP, localIP string) error {
	if t.Groups == nil || wire.GroupEnvelope == nil || wire.ID == "" {
		return fmt.Errorf("groups unavailable")
	}
	e := wire.GroupEnvelope
	remote := net.JoinHostPort(remoteIP, strconv.Itoa(wire.TCPPort))
	if t.Security == nil && !t.groupSenderMatches(e.ActorID, remote) {
		return fmt.Errorf("group sender does not match connection")
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	g, exists := t.Groups.GetGroupRecord(e.GroupID)
	if e.Kind == "transfer-offer" || e.Kind == "transfer-accept" || e.Kind == "transfer-cancel" || e.Kind == "transfer-decline" {
		return t.receiveOwnershipEnvelope(wire, g, exists)
	}
	if e.Kind == "update" || e.Kind == "leave" {
		return t.receiveGroupControl(wire, g, exists)
	}
	if e.Kind == "invite" {
		if e.Definition == nil || e.Definition.ID != e.GroupID || e.Definition.OwnerID != e.ActorID {
			return fmt.Errorf("invalid group invitation")
		}
		if err := validateGroupDefinition(*e.Definition); err != nil {
			return err
		}
		if t.Security != nil {
			return t.secureInvitation(wire, g, exists)
		}
		member := false
		for _, m := range e.Definition.Members {
			member = member || m.ID == e.RecipientID
		}
		if !member {
			return fmt.Errorf("recipient is not a group member")
		}
		if exists {
			if g.SelfID != e.RecipientID || !reflect.DeepEqual(g.Group, *e.Definition) {
				return fmt.Errorf("group definition conflicts with existing membership")
			}
			return nil
		}
		self := t.Store.GetSelfPeer()
		host, port, _ := net.SplitHostPort(e.RecipientID)
		if port != strconv.Itoa(self.TCPPort) || host != self.IPAddress && host != localIP {
			return fmt.Errorf("invitation is addressed to another device")
		}
		t.Groups.PutGroupRecord(domain.GroupRecord{Group: *e.Definition, SelfID: e.RecipientID, Messages: []domain.GroupMessage{}, Outbox: make(map[string]*domain.MessagePayload)})
		t.groupChanged(e.GroupID)
		return nil
	}
	if !exists || e.RecipientID != g.SelfID || e.Kind != "message" || e.Message == nil {
		return fmt.Errorf("group invitation has not arrived or recipient is invalid")
	}
	if t.Security != nil {
		if domain.GroupState(g) != "active" || g.Hidden || e.Revision != g.Group.Revision {
			return fmt.Errorf("group is inactive or membership changed; refresh the group")
		}
		if g.PendingApproval {
			return fmt.Errorf("group invitation needs local approval")
		}
		if err := t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID); err != nil {
			return err
		}
	}
	name := ""
	for _, member := range g.Group.Members {
		if member.ID == e.ActorID {
			name = member.DisplayName
		}
	}
	m := *e.Message
	if m.Kind != "" && m.Kind != "announcement" {
		return fmt.Errorf("unsupported group message kind")
	}
	if m.Kind == "announcement" {
		if t.Security == nil || g.Group.SecurityVersion != 1 || e.ActorID != g.Group.OwnerID || m.FileAttachment != nil || m.ReplyToMessageID != "" || !validGroupText(m.Body, groupAnnouncementMaxRunes) {
			return fmt.Errorf("announcement is not authorized or valid")
		}
	}
	if t.Security != nil {
		m.SenderName = name
		// The TLS identity is already bound to the signed member above. A
		// friendly name is editable profile metadata, not that member's identity.
		if validGroupText(wire.DisplayName, 120) {
			m.SenderName = wire.DisplayName
		}
	}
	if m.FileAttachment != nil {
		if err := t.ValidateGroupAttachment(wire, remoteIP); err != nil {
			return err
		}
		repository, ok := t.Store.(domain.AttachmentRepository)
		if !ok {
			return fmt.Errorf("group file storage unavailable")
		}
		meta, file, err := repository.OpenAttachment(m.FileAttachment.ID)
		if err != nil {
			return fmt.Errorf("group file has not arrived")
		}
		file.Close()
		if meta != *m.FileAttachment {
			return fmt.Errorf("group file metadata does not match stored file")
		}
	}
	if name == "" || m.SenderID != e.ActorID || e.ActorID == g.SelfID || m.GroupID != e.GroupID || !validGroupMessageID(m.ID) || !validGroupText(m.Body, 20000) || !validGroupText(m.SenderName, 120) || m.Timestamp < 1 {
		return fmt.Errorf("invalid group message or membership")
	}
	for _, old := range g.Messages {
		if old.ID == m.ID {
			if old.Body != m.Body || old.SenderID != m.SenderID || old.Kind != m.Kind || !reflect.DeepEqual(old.FileAttachment, m.FileAttachment) {
				return fmt.Errorf("group message ID conflicts with stored message")
			}
			return nil
		}
	}
	if m.Kind == "announcement" {
		if last := lastGroupAnnouncement(g); last > 0 && m.Timestamp-last < groupAnnouncementCooldown.Milliseconds() {
			return fmt.Errorf("announcement rate limit exceeded")
		}
	}
	if len(m.ReplyToMessageID) > 200 {
		return fmt.Errorf("invalid reply reference")
	}
	m.EditedAt = 0
	m.Outgoing = false
	m.Status = "DELIVERED"
	m.Read = false
	m.Deliveries = nil
	m.EditProvenance = nil
	m.DeleteProvenance = nil
	m.WithdrawalKey = ""
	if t.Security != nil {
		groupEditProvenance(&m, g.Group, wire.AuthenticatedDeviceID)
		groupDeleteProvenance(&m, g.Group, wire.AuthenticatedDeviceID)
	}
	if t.Groups.InsertGroupMessage(e.GroupID, m, nil) {
		t.groupChanged(e.GroupID)
		t.Publisher.BroadcastTopic("/topic/messages", &domain.MessagePayload{ID: m.ID, Type: "text", GroupID: g.Group.ID, GroupName: g.Group.Name, From: m.SenderName, DisplayName: m.SenderName, SenderPeerID: remote, To: g.SelfID, Body: m.Body, Timestamp: m.Timestamp, Outgoing: false, Status: "DELIVERED"})
	}
	return nil
}
