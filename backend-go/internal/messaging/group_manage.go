package messaging

import (
	"fmt"
	"strings"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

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
	} else if req.Action == "accept-transfer" {
		if g.PendingTransfer == nil || g.PendingTransfer.Revision != g.Group.Revision+1 || domain.GroupState(g) != "active" {
			return domain.GroupView{}, fmt.Errorf("there is no current ownership offer for this group")
		}
		if len(g.PendingTransfer.OwnershipTransitions) == 0 {
			return domain.GroupView{}, fmt.Errorf("ownership offer is incomplete")
		}
		transition := g.PendingTransfer.OwnershipTransitions[len(g.PendingTransfer.OwnershipTransitions)-1]
		if ownershipOfferCanceled(g, transition.OperationID) {
			return domain.GroupView{}, fmt.Errorf("this ownership offer was already canceled")
		}
		if transition.SuccessorID != g.SelfID || transition.SuccessorDeviceID != t.Security.Identity.ID {
			return domain.GroupView{}, fmt.Errorf("ownership offer is addressed to another member")
		}
		for _, wire := range g.Outbox {
			if wire.GroupEnvelope != nil && wire.GroupEnvelope.Kind == "transfer-accept" && wire.GroupEnvelope.Revision == transition.Revision {
				return domain.GroupSummary(g), nil
			}
		}
		accepted, err := t.Security.AcceptOwnershipOffer(g.Group, *g.PendingTransfer, g.SelfID)
		if err != nil {
			return domain.GroupView{}, err
		}
		var owner *domain.GroupMember
		for i := range g.Group.Members {
			if g.Group.Members[i].ID == transition.PreviousOwnerID {
				owner = &g.Group.Members[i]
				break
			}
		}
		if owner == nil {
			return domain.GroupView{}, fmt.Errorf("previous owner is no longer a group member")
		}
		wire, err := t.ownershipControl(g, *owner, "transfer-accept", &accepted, transition.Revision)
		if err != nil {
			return domain.GroupView{}, err
		}
		if err := t.commitGroupState(g, []*domain.MessagePayload{wire}); err != nil {
			return domain.GroupView{}, err
		}
	} else if req.Action == "cancel-transfer" {
		if g.SelfID != g.Group.OwnerID || g.Group.OwnerDeviceID != t.Security.Identity.ID || g.PendingTransfer == nil || len(g.PendingTransfer.OwnershipTransitions) == 0 {
			return domain.GroupView{}, fmt.Errorf("there is no ownership offer you can cancel")
		}
		transition := g.PendingTransfer.OwnershipTransitions[len(g.PendingTransfer.OwnershipTransitions)-1]
		var successor *domain.GroupMember
		for i := range g.Group.Members {
			if g.Group.Members[i].ID == transition.SuccessorID {
				successor = &g.Group.Members[i]
				break
			}
		}
		if successor == nil {
			return domain.GroupView{}, fmt.Errorf("the offered successor is no longer a group member")
		}
		wire, err := t.ownershipControl(g, *successor, "transfer-cancel", g.PendingTransfer, g.PendingTransfer.Revision)
		if err != nil {
			return domain.GroupView{}, err
		}
		g.PendingTransfer = nil
		if err := recordCanceledOwnershipOffer(&g, transition.OperationID); err != nil {
			return domain.GroupView{}, err
		}
		delete(g.Outbox, transferControlID(g.Group.ID, "transfer-offer", transition.Revision, transition.SuccessorID)+":"+transition.OperationID)
		if err := t.commitGroupState(g, []*domain.MessagePayload{wire}); err != nil {
			return domain.GroupView{}, err
		}
	} else if req.Action == "decline-transfer" {
		if g.PendingTransfer == nil || len(g.PendingTransfer.OwnershipTransitions) == 0 || domain.GroupState(g) != "active" {
			return domain.GroupView{}, fmt.Errorf("there is no current ownership offer to decline")
		}
		transition := g.PendingTransfer.OwnershipTransitions[len(g.PendingTransfer.OwnershipTransitions)-1]
		if transition.SuccessorID != g.SelfID || transition.SuccessorDeviceID != t.Security.Identity.ID {
			return domain.GroupView{}, fmt.Errorf("ownership offer is addressed to another member")
		}
		if ownershipOfferCanceled(g, transition.OperationID) {
			return domain.GroupSummary(g), nil
		}
		var owner *domain.GroupMember
		for i := range g.Group.Members {
			if g.Group.Members[i].ID == transition.PreviousOwnerID {
				owner = &g.Group.Members[i]
				break
			}
		}
		if owner == nil {
			return domain.GroupView{}, fmt.Errorf("previous owner is no longer a group member")
		}
		wire, err := t.ownershipControl(g, *owner, "transfer-decline", g.PendingTransfer, g.PendingTransfer.Revision)
		if err != nil {
			return domain.GroupView{}, err
		}
		g.PendingTransfer = nil
		if err := recordCanceledOwnershipOffer(&g, transition.OperationID); err != nil {
			return domain.GroupView{}, err
		}
		delete(g.Outbox, transferControlID(g.Group.ID, "transfer-offer", transition.Revision, transition.SuccessorID)+":"+transition.OperationID)
		delete(g.Outbox, transferControlID(g.Group.ID, "transfer-accept", transition.Revision, transition.PreviousOwnerID)+":"+transition.OperationID)
		if err := t.commitGroupState(g, []*domain.MessagePayload{wire}); err != nil {
			return domain.GroupView{}, err
		}
	} else if req.Action == "leave" {
		if g.SelfID == g.Group.OwnerID {
			return domain.GroupView{}, fmt.Errorf("the current owner must close this group for everyone before deleting it")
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
			return domain.GroupView{}, fmt.Errorf("only the current owner of an active group can change its name or membership")
		}
		if g.PendingTransfer != nil {
			return domain.GroupView{}, fmt.Errorf("resolve or cancel the pending ownership transfer before changing the group")
		}
		next := domain.CopyGroup(g.Group)
		switch req.Action {
		case "transfer":
			if g.Group.Revision == ^uint64(0) || req.SuccessorID == "" || req.SuccessorID == g.SelfID {
				return domain.GroupView{}, fmt.Errorf("choose an active group member to receive ownership")
			}
			next.Revision = g.Group.Revision + 1
			offer, err := t.Security.CreateOwnershipOffer(g.Group, next, req.SuccessorID)
			if err != nil {
				return domain.GroupView{}, err
			}
			var successor *domain.GroupMember
			for i := range g.Group.Members {
				if g.Group.Members[i].ID == req.SuccessorID {
					successor = &g.Group.Members[i]
					break
				}
			}
			if successor == nil {
				return domain.GroupView{}, fmt.Errorf("choose an existing group member")
			}
			g.PendingTransfer = &offer
			wire, err := t.ownershipControl(g, *successor, "transfer-offer", &offer, offer.Revision)
			if err != nil {
				return domain.GroupView{}, err
			}
			if err := t.commitGroupState(g, []*domain.MessagePayload{wire}); err != nil {
				return domain.GroupView{}, err
			}
			stored, _ := t.Groups.GetGroupRecord(id)
			return domain.GroupSummary(stored), nil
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
				return domain.GroupView{}, fmt.Errorf("choose a member other than the current group owner")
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
