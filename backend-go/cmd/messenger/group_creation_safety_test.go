package main

import (
	"fmt"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestGroupCreationRequiresDurableOwnerRecordBeforeInvitations(t *testing.T) {
	a, b := securityFixture(t), securityFixture(t)
	pairFixtures(t, a, b)
	a.e.store.Options.HistoryIOFault = func(stage string) error {
		if stage == "write" {
			return fmt.Errorf("fixture group creation disk failure")
		}
		return nil
	}
	defer func() { a.e.store.Options.HistoryIOFault = nil }()
	if _, err := a.e.messages.CreateGroup(domain.CreateGroupRequest{Name: "No orphan invitation", Members: []string{b.e.store.GetSelfPeer().ID}}); err == nil {
		t.Fatal("group creation claimed success before its owner record was durable")
	}
	if len(a.e.store.ListGroupRecords()) != 0 {
		t.Fatal("failed group creation left tentative owner state")
	}
	a.e.store.Options.HistoryIOFault = nil
	g, err := a.e.messages.CreateGroup(domain.CreateGroupRequest{Name: "Saved group", Members: []string{b.e.store.GetSelfPeer().ID}})
	if err != nil {
		t.Fatal(err)
	}
	secureWait(t, func() bool { record, ok := b.e.store.GetGroupRecord(g.ID); return ok && record.PendingApproval })
	if len(b.e.store.ListGroupRecords()) != 1 {
		t.Fatal("failed creation sent an orphan invitation")
	}
}
