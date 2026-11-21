package messaging

import (
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestInvitationExpiryIsDurableAndReplaySafe(t *testing.T) {
	now := time.Now().UnixMilli()
	issued := now - time.Hour.Milliseconds()
	record := domain.GroupRecord{PendingApproval: true}
	first := domain.MessagePayload{CreatedAt: issued}
	if err := refreshInvitationExpiry(&record, first); err != nil {
		t.Fatal(err)
	}
	wantExpiry := issued + secureGroupInvitationLifetime.Milliseconds()
	if record.InvitationIssuedAt != issued || record.InvitationExpiresAt != wantExpiry {
		t.Fatalf("unexpected expiry tracking: issued=%d expires=%d", record.InvitationIssuedAt, record.InvitationExpiresAt)
	}
	// Exact replay and older delayed delivery cannot extend the invitation.
	for _, timestamp := range []int64{issued, issued - time.Minute.Milliseconds()} {
		if err := refreshInvitationExpiry(&record, domain.MessagePayload{CreatedAt: timestamp}); err != nil {
			t.Fatal(err)
		}
		if record.InvitationExpiresAt != wantExpiry {
			t.Fatalf("replay changed expiry to %d", record.InvitationExpiresAt)
		}
	}
	// A strictly newer owner-issued invitation is an explicit renewal.
	renewed := issued + time.Minute.Milliseconds()
	if err := refreshInvitationExpiry(&record, domain.MessagePayload{CreatedAt: renewed}); err != nil {
		t.Fatal(err)
	}
	if record.InvitationIssuedAt != renewed || record.InvitationExpiresAt != renewed+secureGroupInvitationLifetime.Milliseconds() {
		t.Fatal("new invitation did not renew the expiry")
	}
}

func TestInvitationExpiryAcceptsLegacyZeroAndRejectsInvalidClock(t *testing.T) {
	if expiry, err := invitationExpiry(0); err != nil || expiry != 0 {
		t.Fatalf("legacy zero timestamp: expiry=%d err=%v", expiry, err)
	}
	if _, err := invitationExpiry(-1); err == nil {
		t.Fatal("negative invitation timestamp was accepted")
	}
	if _, err := invitationExpiry(time.Now().Add(10 * time.Minute).UnixMilli()); err == nil {
		t.Fatal("unreasonably future invitation timestamp was accepted")
	}
}
