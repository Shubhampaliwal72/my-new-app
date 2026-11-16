package security

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func TestGroupMembershipSignatureAndActorBinding(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	pair(t, a, c)
	pair(t, b, c)
	g := domain.Group{ID: "0123456789abcdef0123456789abcdef", Name: "Existing group", OwnerID: a.self.ID, Members: []domain.GroupMember{{ID: a.self.ID, DisplayName: "Owner"}, {ID: b.self.ID, DisplayName: "Member"}, {ID: c.self.ID, DisplayName: "Member"}}}
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.ValidateGroup(g); err != nil {
		t.Fatal(err)
	}
	e := domain.GroupEnvelope{ActorID: c.self.ID, RecipientID: b.self.ID}
	if err := b.manager.GroupActor(g, e, c.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if b.manager.GroupActor(g, e, a.manager.Identity.ID) == nil {
		t.Fatal("paired device impersonated another group member")
	}
	g.Members[1].DeviceID = c.manager.Identity.ID
	if b.manager.ValidateGroup(g) == nil {
		t.Fatal("group membership modified without owner's signature")
	}
}
func TestLegacyGroupRequiresOwnerSignatureAndDeviceApproval(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	g := domain.Group{OwnerID: a.self.ID, Members: []domain.GroupMember{{ID: a.self.ID}, {ID: b.self.ID}}}
	if a.manager.ValidateGroup(g) == nil || b.manager.SignGroup(&g, b.self.ID) == nil {
		t.Fatal("unsigned group or unauthorized owner accepted")
	}
	if err := a.manager.SignGroup(&g, a.self.ID); err == nil {
		t.Fatal("group auto-approved an unknown device")
	}
	pair(t, a, b)
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
}
