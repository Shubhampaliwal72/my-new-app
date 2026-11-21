package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"reflect"
	"sort"
	"strconv"
	"strings"
	"time"
)

func (t *Service) commitGroupState(g domain.GroupRecord, controls []*domain.MessagePayload) error {
	repository, ok := t.Groups.(domain.GroupManagementRepository)
	if !ok {
		return fmt.Errorf("group management storage unavailable")
	}
	if err := repository.CommitGroupState(g, controls); err != nil {
		return err
	}
	t.enqueueGroup(controls)
	t.groupChanged(g.Group.ID)
	return nil
}

func (t *Service) groupControl(g domain.GroupRecord, member domain.GroupMember, kind string) (*domain.MessagePayload, error) {
	wire, err := t.groupEnvelope(g, member, "invite", nil)
	if err != nil {
		return nil, err
	}
	wire.ID = g.Group.ID + ":" + kind + ":" + strconv.FormatUint(g.Group.Revision, 10) + ":" + member.ID
	wire.GroupEnvelope.Kind = kind
	if kind == "leave" {
		wire.GroupEnvelope.Definition = nil
	}
	return wire, nil
}

// An owner serializes revisions, while every device authenticates the owner
// over the existing pinned TLS connection and verifies the signed definition.
func (t *Service) reviseGroup(g domain.GroupRecord, next domain.Group) error {
	if g.Group.Revision == ^uint64(0) {
		return fmt.Errorf("group revision limit reached")
	}
	next.Revision = g.Group.Revision + 1
	if err := t.Security.SignGroup(&next, g.SelfID); err != nil {
		return err
	}
	if err := validateGroupDefinition(next); err != nil {
		return err
	}
	targets := make(map[string]domain.GroupMember)
	for _, member := range g.Group.Members {
		targets[member.ID] = member
	}
	for _, member := range next.Members {
		targets[member.ID] = member
	}
	// Keep unacknowledged removals in later fanout too; an offline removed
	// device must not lose its removal notice when another edit supersedes it.
	for _, wire := range g.Outbox {
		if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "update" && wire.Status != "DELIVERED" {
			id := wire.GroupEnvelope.RecipientID
			if _, found := targets[id]; !found {
				targets[id] = domain.GroupMember{ID: id, DeviceID: wire.TargetDeviceID}
			}
		}
	}
	old := g.Group
	g.Group = next
	ids := make([]string, 0, len(targets))
	for id := range targets {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var controls []*domain.MessagePayload
	for _, id := range ids {
		if id == g.SelfID {
			continue
		}
		kind := "update"
		if !domain.GroupHasMember(old, id) {
			kind = "invite"
		}
		if !domain.GroupHasMember(next, id) {
			kind = "update"
		}
		for _, wire := range g.Outbox {
			if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "invite" && wire.GroupEnvelope.RecipientID == id && wire.Status != "DELIVERED" && domain.GroupHasMember(next, id) {
				kind = "invite"
			}
		}
		wire, err := t.groupControl(g, targets[id], kind)
		if err != nil {
			return err
		}
		controls = append(controls, wire)
	}
	return t.commitGroupState(g, controls)
}

func (t *Service) ManageGroup(id string, req domain.ManageGroupRequest) (domain.GroupView, error) {
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	if t.Groups == nil {
		return domain.GroupView{}, fmt.Errorf("groups unavailable")
	}
	g, ok := t.Groups.GetGroupRecord(id)
	if !ok {
		return domain.GroupView{}, fmt.Errorf("group not found")
	}
	if req.Revision != g.Group.Revision {
		return domain.GroupView{}, fmt.Errorf("the group changed on another device; refresh and try again")
	}
	if req.Action == "delete" {
		if domain.GroupState(g) == "active" || domain.GroupState(g) == "invited" {
			return domain.GroupView{}, fmt.Errorf("leave or close the group before deleting its local history")
		}
		g.Hidden = true
		if err := t.commitGroupState(g, nil); err != nil {
			return domain.GroupView{}, err
		}
		return domain.GroupSummary(g), nil
	}
	if t.Security == nil || g.Group.SecurityVersion != 1 {
		return domain.GroupView{}, fmt.Errorf("enable encrypted group messaging before managing membership")
	}
	if err := t.Security.ValidateGroup(g.Group); err != nil {
		return domain.GroupView{}, err
	}
	if req.Action == "retry" {
		var controls []*domain.MessagePayload
		for _, wire := range g.Outbox {
			if domain.DurableGroupControl(wire) && wire.Status == "FAILED" {
				if err := t.reviewGroupRetry(wire); err != nil {
					return domain.GroupView{}, err
				}
				controls = append(controls, wire)
			}
		}
		if err := t.commitGroupState(g, controls); err != nil {
			return domain.GroupView{}, err
		}
	} else if req.Action == "leave" {
		if g.SelfID == g.Group.OwnerID {
			return domain.GroupView{}, fmt.Errorf("the creator must close this group for everyone before deleting it")
		}
		if g.LeftAt > 0 {
			return domain.GroupSummary(g), nil
		}
		if g.Hidden || g.Group.ClosedAt > 0 || !domain.GroupHasMember(g.Group, g.SelfID) {
			return domain.GroupView{}, fmt.Errorf("you are no longer an active group member")
		}
		g.LeftAt, g.PendingApproval = time.Now().UnixMilli(), false
		var controls []*domain.MessagePayload
		for _, member := range g.Group.Members {
			if member.ID == g.Group.OwnerID {
				wire, err := t.groupControl(g, member, "leave")
				if err != nil {
					return domain.GroupView{}, err
				}
				controls = append(controls, wire)
			}
		}
		if err := t.commitGroupState(g, controls); err != nil {
			return domain.GroupView{}, err
		}
	} else {
		if g.Hidden || domain.GroupState(g) != "active" || g.SelfID != g.Group.OwnerID || g.Group.OwnerDeviceID != t.Security.Identity.ID {
			return domain.GroupView{}, fmt.Errorf("only the creator of an active group can change its name or membership")
		}
		next := domain.CopyGroup(g.Group)
		switch req.Action {
		case "rename":
			next.Name = strings.TrimSpace(req.Name)
			if !validGroupText(next.Name, 80) {
				return domain.GroupView{}, fmt.Errorf("use a group name of 1–80 characters")
			}
			if next.Name == g.Group.Name {
				return domain.GroupSummary(g), nil
			}
		case "add":
			if len(req.Members) == 0 || len(next.Members)+len(req.Members) > domain.MaxGroupMembers {
				return domain.GroupView{}, fmt.Errorf("choose members within the 32-device group limit")
			}
			seen := make(map[string]bool)
			for _, member := range next.Members {
				seen[member.ID] = true
			}
			for _, key := range req.Members {
				peer, found := t.Store.View().PeerRegistry.Lookup(key)
				if !found || seen[peer.ID] {
					return domain.GroupView{}, fmt.Errorf("choose distinct known devices that are not already members")
				}
				seen[peer.ID] = true
				next.Members = append(next.Members, domain.GroupMember{JoinedRevision: g.Group.Revision + 1, ID: peer.ID, DisplayName: peer.DisplayName, Hostname: peer.Hostname})
			}
		case "remove":
			if req.MemberID == g.Group.OwnerID || !domain.GroupHasMember(g.Group, req.MemberID) {
				return domain.GroupView{}, fmt.Errorf("choose a member other than the group creator")
			}
			next.Members = nil
			for _, member := range g.Group.Members {
				if member.ID != req.MemberID {
					next.Members = append(next.Members, member)
				}
			}
		case "close":
			next.ClosedAt = time.Now().UnixMilli()
		default:
			return domain.GroupView{}, fmt.Errorf("unsupported group action")
		}
		if err := t.reviseGroup(g, next); err != nil {
			return domain.GroupView{}, err
		}
	}
	stored, _ := t.Groups.GetGroupRecord(id)
	return domain.GroupSummary(stored), nil
}

func sameGroupOwner(a, b domain.Group) bool {
	return a.ID == b.ID && a.OwnerID == b.OwnerID && a.OwnerDeviceID == b.OwnerDeviceID && a.OwnerPublicKey == b.OwnerPublicKey && a.CreatedAt == b.CreatedAt
}

func (t *Service) receiveGroupControl(wire domain.MessagePayload, g domain.GroupRecord, exists bool) error {
	e := wire.GroupEnvelope
	if t.Security == nil || !exists || g.Group.SecurityVersion != 1 || e.RecipientID != g.SelfID {
		return fmt.Errorf("authenticated existing group required for membership changes")
	}
	if e.Kind == "leave" {
		if g.SelfID != g.Group.OwnerID || g.Group.OwnerDeviceID != t.Security.Identity.ID || e.ActorID == g.Group.OwnerID {
			return fmt.Errorf("only the creator can process a member's departure")
		}
		// A duplicate departure must never affect a later re-invitation.
		if e.Revision > g.Group.Revision {
			return fmt.Errorf("group revision is not available")
		}
		if !domain.GroupHasMember(g.Group, e.ActorID) {
			return nil
		}
		if err := t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID); err != nil {
			return err
		}
		if g.Group.ClosedAt > 0 {
			return nil
		}
		for _, member := range g.Group.Members {
			if member.ID == e.ActorID && member.JoinedRevision > e.Revision {
				return fmt.Errorf("departure predates this member's new invitation")
			}
		}
		next := domain.CopyGroup(g.Group)
		next.Members = nil
		for _, member := range g.Group.Members {
			if member.ID != e.ActorID {
				next.Members = append(next.Members, member)
			}
		}
		return t.reviseGroup(g, next)
	}
	next := e.Definition
	if next == nil || e.ActorID != g.Group.OwnerID || wire.AuthenticatedDeviceID != g.Group.OwnerDeviceID || !sameGroupOwner(g.Group, *next) || e.Revision != next.Revision {
		return fmt.Errorf("membership update is not from this group's authenticated creator")
	}
	if err := validateGroupDefinition(*next); err != nil {
		return err
	}
	if err := t.Security.ValidateGroup(*next); err != nil {
		return err
	}
	if next.Revision < g.Group.Revision {
		return nil
	}
	if next.Revision == g.Group.Revision {
		if !reflect.DeepEqual(g.Group, *next) {
			return fmt.Errorf("conflicting group revision")
		}
		return nil
	}
	if g.Group.ClosedAt > 0 {
		return fmt.Errorf("a closed group cannot be reopened")
	}
	if !domain.GroupHasMember(g.Group, g.SelfID) && domain.GroupHasMember(*next, g.SelfID) {
		return fmt.Errorf("rejoining requires a new group invitation")
	}
	g.Group = domain.CopyGroup(*next)
	if !domain.GroupHasMember(g.Group, g.SelfID) || g.Group.ClosedAt > 0 {
		g.PendingApproval = false
	}
	return t.commitGroupState(g, nil)
}
