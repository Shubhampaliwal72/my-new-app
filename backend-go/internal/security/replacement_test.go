package security

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"path/filepath"
	"testing"
)

func TestNewKeyRequiresRevocationAndFreshExplicitPairing(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	old := domain.MessagePayload{}
	if err := a.manager.Bind(&old, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := a.manager.StartPair(c.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(a.manager, "compare") != nil && session(c.manager, "compare") != nil })
	as, cs := session(a.manager, "compare"), session(c.manager, "compare")
	if a.manager.Confirm(as.ID, b.self.ID) == nil {
		t.Fatal("active trusted key was replaced")
	}
	if err := a.manager.Revoke(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if err := a.manager.Confirm(as.ID, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := c.manager.Confirm(cs.ID, a.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool {
		a.manager.mu.Lock()
		ap := a.manager.sessions[as.ID].State == "paired"
		a.manager.mu.Unlock()
		c.manager.mu.Lock()
		cp := c.manager.sessions[cs.ID].State == "paired"
		c.manager.mu.Unlock()
		return ap && cp
	})
	if a.manager.Bind(&old, b.self.ID) == nil {
		t.Fatal("queued message silently moved to replacement key")
	}
	fresh := domain.MessagePayload{}
	if err := a.manager.Bind(&fresh, b.self.ID); err != nil || fresh.TargetDeviceID != c.manager.Identity.ID {
		t.Fatalf("new user-confirmed recipient failed: %v", err)
	}
	loaded, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil })
	if err != nil || loaded.Trusted(b.manager.Identity.ID) || !loaded.Trusted(c.manager.Identity.ID) {
		t.Fatalf("explicit replacement did not persist safely: %v", err)
	}
}
