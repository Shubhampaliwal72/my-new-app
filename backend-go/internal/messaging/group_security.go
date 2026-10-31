package messaging

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"reflect"
)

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
		return fmt.Errorf("ask the original group creator to secure this group")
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
	if e.Definition == nil || e.ActorID != e.Definition.OwnerID || wire.AuthenticatedDeviceID != e.Definition.OwnerDeviceID {
		return fmt.Errorf("group invitation owner is not authenticated")
	}
	if err := t.Security.GroupActor(*e.Definition, *e, wire.AuthenticatedDeviceID); err != nil {
		return err
	}
	if exists && g.Group.SecurityVersion == 1 {
		if !reflect.DeepEqual(g.Group, *e.Definition) || g.SelfID != e.RecipientID {
			return fmt.Errorf("signed group membership conflict")
		}
		return nil
	}
	record := domain.GroupRecord{Group: domain.CopyGroup(*e.Definition), SelfID: e.RecipientID, PendingApproval: true}
	if err := t.saveSecureGroup(record); err != nil {
		return err
	}
	t.groupChanged(e.GroupID)
	return nil
}
