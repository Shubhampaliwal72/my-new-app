package security

import (
	"crypto/ed25519"
	"encoding/base64"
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

func TestInvitationOwnerKeyMustMatchPairedDeviceIdentity(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	g := domain.Group{ID: "0123456789abcdef0123456789abcdef", Name: "Bound owner", OwnerID: a.self.ID, Revision: 1, CreatedAt: 1, Members: []domain.GroupMember{{ID: a.self.ID, DisplayName: "Owner"}, {ID: b.self.ID, DisplayName: "Member"}}}
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.ValidateGroup(g); err != nil {
		t.Fatalf("verified paired owner was rejected: %v", err)
	}

	// A different valid signing key cannot be substituted for the paired
	// owner's device identity, even when it signs the forged definition.
	forged := domain.CopyGroup(g)
	forged.OwnerPublicKey = base64.StdEncoding.EncodeToString(c.manager.Identity.key.Public().(ed25519.PublicKey))
	forged.Signature = base64.StdEncoding.EncodeToString(signGroupForTest(c, forged))
	if b.manager.ValidateGroup(forged) == nil {
		t.Fatal("substituted owner signing key was accepted")
	}

	// A self-consistent owner signature is still insufficient without an
	// explicitly approved pairing for that owner device.
	unpaired := domain.Group{ID: "ffffffffffffffffffffffffffffffff", Name: "Unpaired owner", OwnerID: c.self.ID, OwnerDeviceID: c.manager.Identity.ID, OwnerPublicKey: base64.StdEncoding.EncodeToString(c.manager.Identity.key.Public().(ed25519.PublicKey)), SecurityVersion: 1, Revision: 1, CreatedAt: 1, Members: []domain.GroupMember{{ID: c.self.ID, DeviceID: c.manager.Identity.ID, DisplayName: "Owner"}, {ID: b.self.ID, DeviceID: b.manager.Identity.ID, DisplayName: "Member"}}}
	unpaired.Signature = base64.StdEncoding.EncodeToString(signGroupForTest(c, unpaired))
	if b.manager.ValidateGroup(unpaired) == nil {
		t.Fatal("unpaired invitation owner was accepted")
	}
}

func signGroupForTest(f *fixture, group domain.Group) []byte {
	return ed25519.Sign(f.manager.Identity.key, domain.GroupSigningBytes(group))
}
