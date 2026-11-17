package security

import (
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupOwnerSignatureBindsEveryMembershipRevisionField(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	g := domain.Group{ID: "0123456789abcdef0123456789abcdef", Name: "Team", OwnerID: a.self.ID, Revision: 1, CreatedAt: 1, Members: []domain.GroupMember{{ID: a.self.ID, DisplayName: "Owner", JoinedRevision: 1}, {ID: b.self.ID, DisplayName: "Member", JoinedRevision: 1}}}
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
	for name, change := range map[string]func(*domain.Group){
		"group-id":          func(g *domain.Group) { g.ID = "ffffffffffffffffffffffffffffffff" },
		"name":              func(g *domain.Group) { g.Name = "forged" },
		"owner":             func(g *domain.Group) { g.OwnerID = b.self.ID },
		"revision":          func(g *domain.Group) { g.Revision++ },
		"close":             func(g *domain.Group) { g.ClosedAt = 10 },
		"creation":          func(g *domain.Group) { g.CreatedAt++ },
		"membership":        func(g *domain.Group) { g.Members = g.Members[:1] },
		"rejoin-generation": func(g *domain.Group) { g.Members[1].JoinedRevision = 0 },
		"owner-key":         func(g *domain.Group) { g.OwnerPublicKey = "invalid" },
		"version":           func(g *domain.Group) { g.SecurityVersion = 2 },
	} {
		t.Run(name, func(t *testing.T) {
			copy := domain.CopyGroup(g)
			change(&copy)
			if b.manager.ValidateGroup(copy) == nil {
				t.Fatal("tampered signed group accepted")
			}
		})
	}
	if err := b.manager.Revoke(a.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if b.manager.ValidateGroup(g) == nil {
		t.Fatal("blocked owner retained group authorization")
	}
}
