package security

import (
	"bytes"
	"encoding/json"
	"os"
	"path/filepath"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestLegacyTrustMigrationPreservesBytesKeysLinksBlocksAndHistory(t *testing.T) {
	a, b, c := newFixture(t), newFixture(t), newFixture(t)
	pair(t, a, b)
	pair(t, a, c)
	if err := a.manager.Revoke(c.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	original, err := json.Marshal(trustFile{1, a.manager.Identity.ID, a.manager.contacts})
	if err != nil {
		t.Fatal(err)
	}
	if err = os.WriteFile(a.manager.path, original, 0600); err != nil {
		t.Fatal(err)
	}
	history := filepath.Join(filepath.Dir(a.manager.path), "messengerdb.json")
	historyBytes := []byte(`{"schemaVersion":3,"messages":{"peer":[{"id":"keep","body":"original"}]}}`)
	if err = os.WriteFile(history, historyBytes, 0600); err != nil {
		t.Fatal(err)
	}
	for restart := 0; restart < 2; restart++ {
		loaded, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil })
		if err != nil {
			t.Fatal(err)
		}
		if loaded.Trusted(b.manager.Identity.ID) || loaded.Trusted(c.manager.Identity.ID) {
			t.Fatal("migration auto-approved a legacy key")
		}
		for id, old := range a.manager.contacts {
			got := loaded.contacts[id]
			if got.DeviceID != old.DeviceID || got.PublicKey != old.PublicKey || got.Fingerprint != old.Fingerprint || got.Conversation != old.Conversation || got.Revoked != old.Revoked || got.Verification != "legacy-unverified" {
				t.Fatal("migration changed existing identity/link/block data")
			}
		}
		backup, err := os.ReadFile(a.manager.path + ".before-explicit-pairing-v2.bak")
		if err != nil || !bytes.Equal(backup, original) {
			t.Fatal("migration backup changed")
		}
		preserved, err := os.ReadFile(history)
		if err != nil || !bytes.Equal(preserved, historyBytes) {
			t.Fatal("history changed during trust migration")
		}
		loaded.Close()
	}
}

func TestInvalidFutureAndUnreadableTrustNeverOverwritten(t *testing.T) {
	for _, input := range []string{"{broken", "null", `{"version":99,"futureOnly":"keep"}`, `{"version":2,"contacts":{}}`} {
		t.Run(input, func(t *testing.T) {
			f := newFixture(t)
			if err := os.WriteFile(f.manager.path, []byte(input), 0600); err != nil {
				t.Fatal(err)
			}
			for restart := 0; restart < 2; restart++ {
				loaded, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil })
				if err == nil || loaded != nil {
					t.Fatal("invalid/future trust opened")
				}
				got, err := os.ReadFile(f.manager.path)
				if err != nil || string(got) != input {
					t.Fatal("failed load changed trust bytes")
				}
			}
		})
	}
	f := newFixture(t)
	if err := os.Remove(f.manager.path); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(f.manager.path, 0700); err != nil {
		t.Fatal(err)
	}
	if loaded, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil }); err == nil || loaded != nil {
		t.Fatal("directory accepted as trust file")
	}
}

func TestTrustMigrationBackupFailureDoesNotReplaceOriginal(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	original, _ := json.Marshal(trustFile{1, a.manager.Identity.ID, a.manager.contacts})
	if err := os.WriteFile(a.manager.path, original, 0600); err != nil {
		t.Fatal(err)
	}
	backup := a.manager.path + ".before-explicit-pairing-v2.bak"
	if err := os.WriteFile(backup, []byte("partial recovery evidence"), 0600); err != nil {
		t.Fatal(err)
	}
	if loaded, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil }); err == nil || loaded != nil {
		t.Fatal("conflicting backup ignored")
	}
	got, _ := os.ReadFile(a.manager.path)
	saved, _ := os.ReadFile(backup)
	if !bytes.Equal(got, original) || string(saved) != "partial recovery evidence" {
		t.Fatal("migration replaced original or backup")
	}
}

func TestPendingRequestBlockPersistsWithoutApproval(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	if err := a.manager.StartPair(b.self.ID); err != nil {
		t.Fatal(err)
	}
	await(t, func() bool { return session(b.manager, "compare") != nil })
	s := session(b.manager, "compare")
	if err := b.manager.BlockRequest(s.ID); err != nil {
		t.Fatal(err)
	}
	if b.manager.Confirm(s.ID, a.self.ID) == nil || b.manager.Trusted(a.manager.Identity.ID) {
		t.Fatal("blocked request established trust")
	}
	loaded, err := New(b.manager.Identity, filepath.Dir(b.manager.path), func() *domain.Peer { return b.self }, func() []*domain.Peer { return nil })
	if err != nil {
		t.Fatal(err)
	}
	defer loaded.Close()
	if !loaded.blockedTarget(a.manager.Identity.ID) || loaded.Trusted(a.manager.Identity.ID) {
		t.Fatal("pending-key block was not retained")
	}
	if err := loaded.Unblock(a.manager.Identity.ID); err != nil {
		t.Fatal(err)
	}
	if loaded.Trusted(a.manager.Identity.ID) {
		t.Fatal("unblocking an unapproved key granted approval")
	}
}

func TestRePairingPausesOldQueueUntilExplicitRetry(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	message := domain.MessagePayload{ID: "saved", TargetPeerID: b.self.ID}
	if err := a.manager.Bind(&message, b.self.ID); err != nil {
		t.Fatal(err)
	}
	old := message.PairingID
	pair(t, a, b)
	if err := a.manager.CheckBound(&message, b.self.ID); err == nil {
		t.Fatal("old queued work auto-resumed after re-pairing")
	}
	if a.manager.ScheduleReviewed(b.self.ID, old) {
		t.Fatal("old schedule remained approved")
	}
	if err := a.manager.BindRetry(&message, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if err := a.manager.CheckBound(&message, b.self.ID); err != nil {
		t.Fatal(err)
	}
	if message.ID != "saved" || message.PairingID == old {
		t.Fatal("explicit retry duplicated identity or kept stale approval")
	}
}

func TestRestartCannotActivatePendingApprovalOrStaleAbortRevokeCurrentPair(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	a.manager.abortPair(&Session{ID: "stale-transcript", DeviceID: b.manager.Identity.ID})
	if !a.manager.Trusted(b.manager.Identity.ID) {
		t.Fatal("stale failure revoked current approval")
	}
	a.manager.mu.Lock()
	c := a.manager.contacts[b.manager.Identity.ID]
	c.Verification = "pending"
	a.manager.contacts[c.DeviceID] = c
	err := a.manager.saveLocked()
	a.manager.mu.Unlock()
	if err != nil {
		t.Fatal(err)
	}
	loaded, err := New(a.manager.Identity, filepath.Dir(a.manager.path), func() *domain.Peer { return a.self }, func() []*domain.Peer { return nil })
	if err != nil {
		t.Fatal(err)
	}
	defer loaded.Close()
	if loaded.Trusted(b.manager.Identity.ID) || loaded.contacts[b.manager.Identity.ID].Verification != "legacy-unverified" {
		t.Fatal("restart completed an interrupted approval")
	}
}

func TestTrustBackupCannotAliasOriginalWithSymlink(t *testing.T) {
	f := newFixture(t)
	original, _ := json.Marshal(trustFile{1, f.manager.Identity.ID, map[string]Contact{}})
	if err := os.WriteFile(f.manager.path, original, 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(f.manager.path, f.manager.path+".before-explicit-pairing-v2.bak"); err != nil {
		t.Skip("NOT VERIFIED: creating symbolic links is not permitted by this Windows account")
	}
	loaded, err := New(f.manager.Identity, filepath.Dir(f.manager.path), func() *domain.Peer { return f.self }, func() []*domain.Peer { return nil })
	if err == nil || loaded != nil {
		t.Fatal("backup alias accepted; migration could destroy its own backup")
	}
	got, _ := os.ReadFile(f.manager.path)
	if !bytes.Equal(got, original) {
		t.Fatal("backup alias caused original history to change")
	}
}
