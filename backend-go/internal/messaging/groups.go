package messaging

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

func randomGroupID() (string, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return hex.EncodeToString(b), nil
}
func validGroupText(text string, limit int) bool {
	return strings.TrimSpace(text) != "" && utf8.ValidString(text) && utf8.RuneCountInString(text) <= limit
}
func validGroupMessageID(id string) bool {
	if len(id) < 1 || len(id) > 80 {
		return false
	}
	for _, c := range id {
		if !(c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '-' || c == '_') {
			return false
		}
	}
	return true
}

func (t *Service) groupChanged(id string) {
	t.Publisher.BroadcastTopic("/topic/groups", map[string]string{"groupId": id})
}
func (t *Service) groupEnvelope(g domain.GroupRecord, member domain.GroupMember, kind string, message *domain.GroupMessage) (*domain.MessagePayload, error) {
	now := time.Now().UnixMilli()
	e := &domain.GroupEnvelope{Revision: g.Group.Revision, GroupID: g.Group.ID, ActorID: g.SelfID, RecipientID: member.ID, Kind: kind, Message: message}
	id := g.Group.ID + ":invite:" + member.ID
	if g.Group.Revision > 0 {
		id += ":" + strconv.FormatUint(g.Group.Revision, 10)
	}
	if kind == "invite" {
		invitationID, err := domain.ClearID()
		if err != nil {
			return nil, err
		}
		id += ":" + invitationID
		definition := domain.CopyGroup(g.Group)
		e.Definition = &definition
	} else {
		id = g.Group.ID + ":" + message.ID + ":" + member.ID
	}
	self := t.Store.GetSelfPeer()
	wire := &domain.MessagePayload{ID: id, Type: "PROBE", Body: domain.GroupOffer, GroupEnvelope: e, From: self.DisplayName, DisplayName: self.DisplayName, SenderPeerID: self.ID, TargetPeerID: member.ID, To: member.ID, Outgoing: true, CreatedAt: now, Timestamp: now, Status: "SENDING", NextRetryTime: now}
	if t.Security != nil {
		wire.DeviceID = t.Security.Identity.ID
		wire.TargetDeviceID = member.DeviceID
		if conversation, ok := t.Security.Conversation(member.DeviceID); ok {
			wire.TargetPeerID = conversation
		}
		wire.PairingID, _ = t.Security.ApprovalToken(member.DeviceID)
	}
	if message != nil && message.FileAttachment != nil {
		file := *message.FileAttachment
		wire.FileAttachment = &file
		if t.Security != nil {
			var err error
			wire.TransferID, err = domain.ClearID()
			if err != nil {
				return nil, err
			}
			wire.TransferOccurrence, err = domain.ClearID()
			if err != nil {
				return nil, err
			}
			if wire.DeviceID == "" || wire.TargetDeviceID == "" || wire.PairingID == "" {
				return nil, fmt.Errorf("paired group file transfer unavailable")
			}
		}
	}
	return wire, nil
}
func (t *Service) enqueueGroup(envelopes []*domain.MessagePayload) {
	for _, envelope := range envelopes {
		t.Network.EnqueueMessage(envelope, nil)
	}
}
func (t *Service) CreateGroup(req domain.CreateGroupRequest) (domain.GroupView, error) {
	if t.Groups == nil {
		return domain.GroupView{}, fmt.Errorf("groups unavailable")
	}
	req.Name = strings.TrimSpace(req.Name)
	if !validGroupText(req.Name, 80) || len(req.Members) < 1 || len(req.Members) >= domain.MaxGroupMembers {
		return domain.GroupView{}, fmt.Errorf("use a name up to 80 characters and choose 1–31 other devices")
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	self := t.Store.GetSelfPeer()
	members := []domain.GroupMember{{JoinedRevision: 1, ID: self.ID, DisplayName: self.DisplayName, Hostname: self.Hostname}}
	seen := map[string]bool{self.ID: true}
	for _, id := range req.Members {
		peer, ok := t.Store.View().PeerRegistry.Lookup(id)
		if !ok || peer.ID == self.ID || seen[peer.ID] {
			return domain.GroupView{}, fmt.Errorf("choose distinct known devices")
		}
		seen[peer.ID] = true
		members = append(members, domain.GroupMember{JoinedRevision: 1, ID: peer.ID, DisplayName: peer.DisplayName, Hostname: peer.Hostname})
	}
	id, err := randomGroupID()
	if err != nil {
		return domain.GroupView{}, err
	}
	g := domain.GroupRecord{Group: domain.Group{Revision: 1, ID: id, Name: req.Name, OwnerID: self.ID, CreatedAt: time.Now().UnixMilli(), Members: members}, SelfID: self.ID, Messages: []domain.GroupMessage{}, Outbox: make(map[string]*domain.MessagePayload)}
	if t.Security != nil {
		if err := t.Security.SignGroup(&g.Group, g.SelfID); err != nil {
			return domain.GroupView{}, err
		}
	}
	if err := validateGroupDefinition(g.Group); err != nil {
		return domain.GroupView{}, err
	}
	if _, exists := t.Groups.GetGroupRecord(id); exists {
		return domain.GroupView{}, fmt.Errorf("could not create group")
	}
	var envelopes []*domain.MessagePayload
	for _, member := range members[1:] {
		wire, err := t.groupEnvelope(g, member, "invite", nil)
		if err != nil {
			return domain.GroupView{}, err
		}
		envelopes = append(envelopes, wire)
	}
	if err := t.commitGroupState(g, envelopes); err != nil {
		return domain.GroupView{}, err
	}
	stored, _ := t.Groups.GetGroupRecord(id)
	return domain.GroupSummary(stored), nil
}
func (t *Service) SendGroupMessage(id string, req domain.GroupSendRequest) (domain.GroupMessage, error) {
	if t.Groups == nil {
		return domain.GroupMessage{}, fmt.Errorf("groups unavailable")
	}
	if !validGroupMessageID(req.ID) || !validGroupText(req.Body, 20000) || req.Kind != "" && req.Kind != "announcement" {
		return domain.GroupMessage{}, fmt.Errorf("use a valid message ID and 1–20,000 characters")
	}
	if req.Kind == "announcement" && (!validGroupText(req.Body, groupAnnouncementMaxRunes)) {
		return domain.GroupMessage{}, fmt.Errorf("announcements must be 1–2,000 characters")
	}
	if req.Kind == "announcement" && (req.FileAttachment != nil || req.ReplyToMessageID != "") {
		return domain.GroupMessage{}, fmt.Errorf("announcements cannot include attachments or replies")
	}
	if req.FileAttachment != nil {
		if err := req.FileAttachment.Validate(); err != nil {
			return domain.GroupMessage{}, err
		}
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	g, ok := t.Groups.GetGroupRecord(id)
	if !ok {
		return domain.GroupMessage{}, fmt.Errorf("group not found")
	}
	if domain.GroupState(g) != "active" || g.Hidden {
		return domain.GroupMessage{}, fmt.Errorf("this group is no longer active on your device")
	}
	if t.Security != nil {
		if g.PendingApproval {
			return domain.GroupMessage{}, fmt.Errorf("accept this group invitation in Paired devices first")
		}
		if err := t.Security.GroupReady(g.Group); err != nil {
			return domain.GroupMessage{}, err
		}
	}
	if req.Kind == "announcement" {
		if t.Security == nil || g.Group.SecurityVersion != 1 || g.SelfID != g.Group.OwnerID {
			return domain.GroupMessage{}, fmt.Errorf("only the owner of an accepted secure group can send announcements")
		}
	}
	for _, old := range g.Messages {
		if old.ID == req.ID {
			if !old.Outgoing || old.Body != req.Body || old.Kind != req.Kind {
				return domain.GroupMessage{}, fmt.Errorf("message ID already exists")
			}
			if req.FileAttachment != nil && (old.FileAttachment == nil || *old.FileAttachment != *req.FileAttachment) {
				return domain.GroupMessage{}, fmt.Errorf("message attachment conflicts with stored message")
			}
			return t.retryGroupMessage(g, old)
		}
	}
	if req.Kind == "announcement" {
		if last := lastGroupAnnouncement(g); last > 0 && time.Since(time.UnixMilli(last)) < groupAnnouncementCooldown {
			return domain.GroupMessage{}, fmt.Errorf("please wait before sending another group announcement")
		}
	}
	if req.ReplyToMessageID != "" {
		found := false
		for _, old := range g.Messages {
			found = found || old.ID == req.ReplyToMessageID
		}
		if !found || len(req.ReplyToMessageID) > 200 {
			return domain.GroupMessage{}, fmt.Errorf("original message is not in this group")
		}
	}
	message := domain.GroupMessage{Kind: req.Kind, ReplyToMessageID: req.ReplyToMessageID, ID: req.ID, GroupID: id, SenderID: g.SelfID, SenderName: t.Store.GetSelfPeer().DisplayName, Body: req.Body, Timestamp: time.Now().UnixMilli(), Outgoing: true, Read: true, Status: "SENDING", Deliveries: make(map[string]string)}
	var envelopes []*domain.MessagePayload
	message.FileAttachment = req.FileAttachment
	if t.Security != nil && message.FileAttachment == nil {
		var err error
		message.EditOrigin, err = domain.NewEditOrigin()
		if err != nil {
			return domain.GroupMessage{}, err
		}
		groupEditProvenance(&message, g.Group, t.Security.Identity.ID)
	}
	if t.Security != nil && message.FileAttachment != nil {
		var err error
		message.DeleteOrigin, err = domain.NewEditOrigin()
		if err != nil {
			return domain.GroupMessage{}, err
		}
		groupDeleteProvenance(&message, g.Group, t.Security.Identity.ID)
	}
	for _, member := range g.Group.Members {
		if member.ID != g.SelfID {
			message.Deliveries[member.ID] = "SENDING"
			wire, err := t.groupEnvelope(g, member, "message", &message)
			if err != nil {
				return domain.GroupMessage{}, err
			}
			envelopes = append(envelopes, wire)
		}
	}
	if len(envelopes) == 0 {
		message.Status = "DELIVERED"
	}
	if !t.Groups.InsertGroupMessage(id, message, envelopes) {
		return domain.GroupMessage{}, fmt.Errorf("could not save group message")
	}
	if t.Security != nil && message.FileAttachment != nil {
		preparer, ok := t.Groups.(interface {
			PrepareOutgoingGroupTransfers(string, []*domain.MessagePayload) error
		})
		if !ok {
			return domain.GroupMessage{}, fmt.Errorf("resumable group transfer storage unavailable")
		}
		if err := preparer.PrepareOutgoingGroupTransfers(id, envelopes); err != nil {
			return domain.GroupMessage{}, err
		}
	}
	t.enqueueGroup(envelopes)
	t.groupChanged(id)
	return message, nil
}
func (t *Service) RetryGroupInvitations(id string) error {
	if t.Groups == nil {
		return fmt.Errorf("groups unavailable")
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	g, ok := t.Groups.GetGroupRecord(id)
	if !ok || g.SelfID != g.Group.OwnerID || domain.GroupState(g) != "active" || g.Hidden {
		return fmt.Errorf("only the group creator can resend invitations")
	}
	if t.Security != nil {
		if err := t.Security.GroupReady(g.Group); err != nil {
			return err
		}
	}
	var envelopes []*domain.MessagePayload
	for _, member := range g.Group.Members {
		if member.ID == g.SelfID {
			continue
		}
		// This endpoint is invoked only by an explicit owner action. Re-send even
		// a previously delivered invitation so an expired invitation can be
		// renewed. Receivers treat an identical signed revision idempotently.
		wire, err := t.groupEnvelope(g, member, "invite", nil)
		if err != nil {
			return err
		}
		envelopes = append(envelopes, wire)
	}
	if len(envelopes) == 0 {
		return nil
	}
	return t.commitGroupState(g, envelopes)
}
