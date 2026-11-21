package messaging

import (
	"bytes"
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (t *Service) receiveGroupControl(wire domain.MessagePayload, g domain.GroupRecord, exists bool) error {
	e := wire.GroupEnvelope
	if t.Security == nil || !exists || g.Group.SecurityVersion != 1 || e.RecipientID != g.SelfID {
		return fmt.Errorf("authenticated existing group required for membership changes")
	}
	if e.Kind == "leave" {
		if g.SelfID != g.Group.OwnerID || g.Group.OwnerDeviceID != t.Security.Identity.ID || e.ActorID == g.Group.OwnerID {
			return fmt.Errorf("only the current owner can process a member's departure")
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
	if next == nil || e.Revision != next.Revision {
		return fmt.Errorf("membership update is missing its signed definition")
	}
	if next.Revision == g.Group.Revision && bytes.Equal(domain.GroupSigningBytes(g.Group), domain.GroupSigningBytes(*next)) {
		if err := validateGroupDefinition(*next); err != nil {
			return err
		}
		if err := t.Security.ValidateGroup(*next); err != nil {
			return err
		}
		if !knownGroupAuthority(g.Group, e.ActorID, wire.AuthenticatedDeviceID) {
			return fmt.Errorf("membership replay is not from an owner in the accepted transition history")
		}
		return t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID)
	}
	if next.Revision < g.Group.Revision && transitionPresent(g.Group, *next) {
		if !knownGroupAuthority(g.Group, e.ActorID, wire.AuthenticatedDeviceID) {
			return fmt.Errorf("stale membership update is not from an accepted owner")
		}
		return t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID)
	}
	ownershipChanged := next.OwnerID != g.Group.OwnerID || next.OwnerDeviceID != g.Group.OwnerDeviceID || next.OwnerPublicKey != g.Group.OwnerPublicKey
	if ownershipChanged {
		if err := validateGroupDefinition(*next); err != nil {
			return err
		}
		if err := t.Security.ValidateGroup(*next); err != nil {
			return err
		}
		if err := domain.VerifyOwnershipUpdate(g.Group, *next); err != nil {
			return err
		}
		validSender := knownGroupAuthority(*next, e.ActorID, wire.AuthenticatedDeviceID)
		if !validSender {
			return fmt.Errorf("ownership update sender is not bound to the authorized transition")
		}
		if err := t.Security.GroupActor(g.Group, *e, wire.AuthenticatedDeviceID); err != nil {
			return err
		}
	} else if e.ActorID != g.Group.OwnerID || wire.AuthenticatedDeviceID != g.Group.OwnerDeviceID || !sameGroupOwner(g.Group, *next) {
		return fmt.Errorf("membership update is not from this group's authenticated owner")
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
		if !bytes.Equal(domain.GroupSigningBytes(g.Group), domain.GroupSigningBytes(*next)) {
			return fmt.Errorf("conflicting group revision")
		}
		return nil
	}
	if !ownershipChanged && !ownershipHistoryContinues(g.Group, *next) {
		return fmt.Errorf("membership update rewrites the accepted ownership history")
	}
	if g.Group.ClosedAt > 0 {
		return fmt.Errorf("a closed group cannot be reopened")
	}
	if !domain.GroupHasMember(g.Group, g.SelfID) && domain.GroupHasMember(*next, g.SelfID) {
		return fmt.Errorf("rejoining requires a new group invitation")
	}
	g.Group = domain.CopyGroup(*next)
	if g.PendingTransfer != nil && sameOwnershipOffer(*g.PendingTransfer, *next) {
		g.PendingTransfer = nil
	}
	if !domain.GroupHasMember(g.Group, g.SelfID) || g.Group.ClosedAt > 0 {
		g.PendingApproval = false
	}
	return t.commitGroupState(g, nil)
}
