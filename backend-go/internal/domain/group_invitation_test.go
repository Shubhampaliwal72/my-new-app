package domain

import (
	"encoding/json"
	"testing"
	"time"
)

func TestInvitationExpiryStateAndLegacyCompatibility(t *testing.T) {
	now := time.Now().UnixMilli()
	record := GroupRecord{Group: Group{OwnerID: "owner", Members: []GroupMember{{ID: "owner"}, {ID: "self"}}}, SelfID: "self", PendingApproval: true, InvitationExpiresAt: now + time.Minute.Milliseconds()}
	if got := GroupState(record); got != "invited" {
		t.Fatalf("before expiry: got %q", got)
	}
	if !InvitationExpired(record, record.InvitationExpiresAt) {
		t.Fatal("expiry boundary should be inclusive")
	}
	// GroupState uses wall-clock time, while the helper keeps the boundary injectable.
	record.InvitationExpiresAt = now - 1
	if got := GroupState(record); got != "expired" {
		t.Fatalf("after expiry: got %q", got)
	}
	record.InvitationExpiresAt = 0
	if got := GroupState(record); got != "invited" {
		t.Fatalf("legacy invitation was invalidated: got %q", got)
	}
	record.PendingApproval = false
	record.InvitationExpiresAt = 1
	if got := GroupState(record); got != "active" {
		t.Fatalf("accepted group expired: got %q", got)
	}
}

func TestInvitationExpirySurvivesHistoryPersistenceRoundTrip(t *testing.T) {
	original := GroupRecord{Group: Group{OwnerID: "owner", Members: []GroupMember{{ID: "owner"}, {ID: "self"}}}, SelfID: "self", PendingApproval: true, InvitationIssuedAt: 100, InvitationExpiresAt: 200}
	encoded, err := json.Marshal(original)
	if err != nil {
		t.Fatal(err)
	}
	var restored GroupRecord
	if err := json.Unmarshal(encoded, &restored); err != nil {
		t.Fatal(err)
	}
	if restored.InvitationIssuedAt != original.InvitationIssuedAt || restored.InvitationExpiresAt != original.InvitationExpiresAt || !InvitationExpired(restored, 200) {
		t.Fatal("invitation expiry did not survive history persistence")
	}
}
