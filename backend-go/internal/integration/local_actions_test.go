package integration

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
)

func TestLocalActionsDoNotAlterAnotherComputersCopies(t *testing.T) {
	a, ta, _, _, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, _, _, _ := setupTestInstance(t)
	defer tb.Stop()
	a.UpsertPeer(b.GetSelfPeer())
	b.UpsertPeer(a.GetSelfPeer())
	target := b.GetSelfPeer().ID
	if _, err := ta.SendMessage("local-actions-original", target, "original on both PCs", "text"); err != nil {
		t.Fatal(err)
	}
	waitForFileMessage(t, b, a.GetSelfPeer().ID, "local-actions-original", "")
	if _, err := a.EditLocalMessage(domain.LocalEditRequest{PeerID: target, MessageID: "local-actions-original", Body: "changed on A only"}); err != nil {
		t.Fatal(err)
	}
	if got := b.LocalMessageHistory(a.GetSelfPeer().ID)[0]; got.Body != "original on both PCs" || got.LocalEdit != nil {
		t.Fatal("local edit changed receiver copy")
	}
	group, err := ta.CreateGroup(domain.CreateGroupRequest{Name: "Local actions", Members: []string{target}})
	if err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, b, group.ID, func(g domain.GroupRecord) bool { return len(g.Group.Members) == 2 })
	if _, err = ta.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-local-actions", Body: "original group text"}); err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, b, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 1 })
	awaitGroup(t, a, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 1 && g.Messages[0].Status == "DELIVERED" })
	if _, err = a.EditLocalMessage(domain.LocalEditRequest{PeerID: "group:" + group.ID, MessageID: "group-local-actions", Body: "local group correction"}); err != nil {
		t.Fatal(err)
	}
	if err = a.DeleteLocalGroupMessage(group.ID, "group-local-actions"); err != nil {
		t.Fatal(err)
	}
	remote, _ := b.GetGroupRecord(group.ID)
	if len(remote.Messages) != 1 || remote.Messages[0].Body != "original group text" {
		t.Fatal("local deletion changed remote group history")
	}
}
