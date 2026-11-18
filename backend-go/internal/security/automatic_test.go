package security

import (
	"crypto/tls"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"testing"
	"time"
)

func TestUnknownDeviceCannotLearnTrustAutomatically(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if _, err := a.manager.DeviceFor(b.self.ID); err == nil {
		t.Fatal("unknown device auto-trusted")
	}
	if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("lookup created trust")
	}
	for _, protocol := range []string{AutoProtocol, "lymora-data/3", "lymora-pair/1"} {
		raw, err := net.DialTimeout("tcp", b.self.ID, time.Second)
		if err != nil {
			t.Fatal(err)
		}
		conn := tls.Client(raw, a.manager.tlsConfig(protocol, ""))
		if err = conn.Handshake(); err == nil {
			conn.Close()
			t.Fatal("old protocol admitted", protocol)
		}
		conn.Close()
	}
}
func TestPairedConnectionsKeepBlockingAndKeyContinuity(t *testing.T) {
	a, b, other := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	if conn, err := a.manager.Dial(b.self.ID, other.self.ID, time.Second); err == nil {
		conn.Close()
		t.Fatal("replacement key admitted")
	}
	if err := a.manager.Revoke(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := a.manager.DeviceFor(b.self.ID); err == nil {
		t.Fatal("blocked outbound admitted")
	}
	if conn, err := b.manager.Dial(a.self.ID, a.self.ID, time.Second); err == nil {
		conn.Close()
		t.Fatal("blocked inbound admitted")
	}
	if err := a.manager.Unblock(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	conn, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	conn.Close()
	if err := a.manager.Forget(b.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if a.manager.Trusted(b.manager.Identity.ID) || a.manager.Unblock(b.manager.Identity.ID) == nil {
		t.Fatal("reset restored approval")
	}
}
func TestSignedGroupMemberCannotBypassPairing(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	pair(t, a, c)
	g := domain.Group{OwnerID: a.self.ID, Members: []domain.GroupMember{{ID: a.self.ID}, {ID: b.self.ID}, {ID: c.self.ID}}}
	if err := a.manager.SignGroup(&g, a.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.GroupReady(g); err == nil {
		t.Fatal("signed group automatically approved unknown member")
	}
	if b.manager.Trusted(c.manager.Identity.ID) {
		t.Fatal("group member auto-trusted")
	}
	pair(t, b, c)
	if err := b.manager.GroupReady(g); err != nil {
		t.Fatal(err)
	}
	if _, err := b.manager.learnExpectedDevice(c.self.ID, a.manager.Identity.ID); err == nil {
		t.Fatal("wrong expected group key admitted")
	}
}
func TestPairingRejectsUnsupportedHelloWithoutSavingKey(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	for _, version := range []int{0, 1, 3, 999} {
		conn, err := a.manager.client(b.self.ID, PairProtocol, "", time.Second)
		if err != nil {
			t.Fatal(err)
		}
		conn.SetDeadline(time.Now().Add(time.Second))
		if err = writeControl(conn, hello{Version: version, Port: a.self.TCPPort}); err != nil {
			conn.Close()
			t.Fatal(err)
		}
		var reply hello
		err = readControl(conn, &reply)
		conn.Close()
		if err == nil {
			t.Fatal("invalid hello accepted", version)
		}
		if b.manager.Trusted(a.manager.Identity.ID) {
			t.Fatal("malformed request saved trust", version)
		}
	}
}
func TestSimultaneousRequestsConvergeWithoutImplicitApproval(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if err := a.manager.StartPair(b.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.StartPair(a.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool {
		as, bs := session(a.manager, "compare"), session(b.manager, "compare")
		return as != nil && bs != nil && as.ID == bs.ID
	})
	// Wait for both outgoing workers to leave connection setup before confirming.
	time.Sleep(50 * time.Millisecond)
	as, bs := session(a.manager, "compare"), session(b.manager, "compare")
	if as == nil || bs == nil || as.ID != bs.ID {
		t.Fatal("requests did not converge")
	}
	if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("request auto-approved")
	}
	if err := a.manager.Confirm(as.ID, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := b.manager.Confirm(bs.ID, a.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool {
		return a.manager.Trusted(b.manager.Identity.ID) && b.manager.Trusted(a.manager.Identity.ID)
	})
}
