package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

const secureGroupInvitationLifetime = 30 * 24 * time.Hour
const maxInvitationClockSkew = 5 * time.Minute

func invitationExpiry(createdAt int64) (int64, error) {
	if createdAt < 0 {
		return 0, fmt.Errorf("group invitation timestamp is invalid")
	}
	if createdAt == 0 { // Compatibility with invitations created before expiry tracking.
		return 0, nil
	}
	now := time.Now().UnixMilli()
	if createdAt > now+maxInvitationClockSkew.Milliseconds() {
		return 0, fmt.Errorf("group invitation timestamp is too far in the future")
	}
	return createdAt + secureGroupInvitationLifetime.Milliseconds(), nil
}

func refreshInvitationExpiry(record *domain.GroupRecord, wire domain.MessagePayload) error {
	issuedAt := wire.CreatedAt
	if issuedAt <= record.InvitationIssuedAt {
		return nil // Duplicate or delayed delivery must not extend the invitation.
	}
	expiresAt, err := invitationExpiry(issuedAt)
	if err != nil {
		return err
	}
	record.InvitationIssuedAt = issuedAt
	record.InvitationExpiresAt = expiresAt
	return nil
}

func (t *Service) saveSecureGroup(record domain.GroupRecord) error {
	store, ok := t.Store.(interface {
		PutSecureGroup(domain.GroupRecord) error
	})
	if !ok {
		return fmt.Errorf("secure group storage unavailable")
	}
	return store.PutSecureGroup(record)
}
func (t *Service) SecureGroup(id string) error {
	if t.Security == nil || t.Groups == nil {
		return fmt.Errorf("device security unavailable")
	}
	t.AcceptMu.Lock()
	g, ok := t.Groups.GetGroupRecord(id)
	if !ok || g.SelfID != g.Group.OwnerID {
		t.AcceptMu.Unlock()
		return fmt.Errorf("ask the current group owner to secure this group")
	}
	if g.Group.SecurityVersion == 0 {
		if err := t.Security.SignGroup(&g.Group, g.SelfID); err != nil {
			t.AcceptMu.Unlock()
			return err
		}
		g.PendingApproval = false
		if err := t.saveSecureGroup(g); err != nil {
			t.AcceptMu.Unlock()
			return err
		}
	}
	t.AcceptMu.Unlock()
	return t.RetryGroupInvitations(id)
}
func (t *Service) AcceptSecureGroup(id string) error {
	if t.Security == nil || t.Groups == nil {
		return fmt.Errorf("device security unavailable")
	}
	t.AcceptMu.Lock()
	defer t.AcceptMu.Unlock()
	g, ok := t.Groups.GetGroupRecord(id)
	if !ok || !g.PendingApproval {
		return fmt.Errorf("group invitation not found")
	}
	if domain.InvitationExpired(g, time.Now().UnixMilli()) {
		return fmt.Errorf("group invitation expired; ask the owner to resend it")
	}
	if err := t.Security.GroupReady(g.Group); err != nil {
		return err
	}
	g.PendingApproval = false
	if err := t.saveSecureGroup(g); err != nil {
		return err
	}
	t.groupChanged(id)
	return nil
}
func (t *Service) secureInvitation(wire domain.MessagePayload, g domain.GroupRecord, exists bool) error {
	e := wire.GroupEnvelope
	if e.Definition == nil || e.ActorID != e.Definition.OwnerID || wire.AuthenticatedDeviceID != e.Definition.OwnerDeviceID || e.Revision != e.Definition.Revision {
		return fmt.Errorf("group invitation owner is not authenticated")
	}
	if err := t.Security.GroupActor(*e.Definition, *e, wire.AuthenticatedDeviceID); err != nil {
		return err
	}
	if _, err := invitationExpiry(wire.CreatedAt); err != nil {
		return err
	}
	if exists && g.Group.SecurityVersion == 1 {
		if !sameGroupOwner(g.Group, *e.Definition) || g.SelfID != e.RecipientID || e.Revision != e.Definition.Revision {
			return fmt.Errorf("signed group membership conflict")
		}
		if !ownershipHistoryContinues(g.Group, *e.Definition) {
			return fmt.Errorf("signed group update rewrites accepted ownership history")
		}
		if e.Definition.Revision < g.Group.Revision {
			return nil
		}
		if e.Definition.Revision == g.Group.Revision {
			if domain.GroupEvidenceKey(g.Group) != domain.GroupEvidenceKey(*e.Definition) {
				return fmt.Errorf("signed group membership conflict")
			}
			if g.PendingApproval && wire.CreatedAt > g.InvitationIssuedAt {
				if err := refreshInvitationExpiry(&g, wire); err != nil {
					return err
				}
				if err := t.commitGroupState(g, nil); err != nil {
					return err
				}
				t.groupChanged(e.GroupID)
			}
			return nil
		}
		if g.Group.ClosedAt > 0 {
			return fmt.Errorf("a closed group cannot be reopened")
		}
		wasActive := domain.GroupState(g) == "active"
		g.Group = domain.CopyGroup(*e.Definition)
		if !wasActive {
			g.PendingApproval, g.LeftAt, g.Hidden = true, 0, false
			if err := refreshInvitationExpiry(&g, wire); err != nil {
				return err
			}
		}
		return t.commitGroupState(g, nil)
	}
	record := domain.GroupRecord{Group: domain.CopyGroup(*e.Definition), SelfID: e.RecipientID, PendingApproval: true}
	if err := refreshInvitationExpiry(&record, wire); err != nil {
		return err
	}
	if err := t.saveSecureGroup(record); err != nil {
		return err
	}
	t.groupChanged(e.GroupID)
	return nil
}
