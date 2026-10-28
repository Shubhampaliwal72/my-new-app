package integration

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"testing"
	"time"
)

func TestExpansionReplyCrossesLoopbackAndRejectsMissingOriginal(t *testing.T) {
	a, ta, _, _, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, _, _, _ := setupTestInstance(t)
	defer tb.Stop()
	a.UpsertPeer(b.GetSelfPeer())
	b.UpsertPeer(a.GetSelfPeer())
	target := b.GetSelfPeer().ID
	source := a.GetSelfPeer().ID
	a.InsertMemory("127.0.0.1:1234", &MessagePayload{ID: "another-conversation", Type: "text", Body: "not shared", From: "me", To: "127.0.0.1:1234", Timestamp: 1, Outgoing: true})
	if _, err := ta.SendReply(domain.SendMessageRequest{ID: "cross-reply", TargetPeerID: target, Body: "no", ReplyToMessageID: "another-conversation"}, time.Now()); err == nil {
		t.Fatal("reply crossed conversation boundary")
	}
	if _, err := ta.SendMessage("original", target, "hello", "text"); err != nil {
		t.Fatal(err)
	}
	waitForFileMessage(t, b, source, "original", "")
	if _, err := ta.SendReply(domain.SendMessageRequest{ID: "reply", TargetPeerID: target, Body: "answer", ReplyToMessageID: "original"}, time.Now()); err != nil {
		t.Fatal(err)
	}
	received := waitForFileMessage(t, b, source, "reply", "")
	if received.ReplyToMessageID != "original" {
		t.Fatal("reply reference was lost on TCP")
	}
	if _, err := ta.SendReply(domain.SendMessageRequest{ID: "bad-reply", TargetPeerID: target, Body: "no", ReplyToMessageID: "not-in-this-chat"}, time.Now()); err == nil {
		t.Fatal("missing original accepted")
	}
	group, err := ta.CreateGroup(domain.CreateGroupRequest{Name: "Replies", Members: []string{target}})
	if err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, b, group.ID, func(g domain.GroupRecord) bool { return len(g.Group.Members) == 2 })
	_, err = ta.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-original", Body: "group hello"})
	if err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, b, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 1 })
	_, err = tb.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-reply", Body: "group answer", ReplyToMessageID: "group-original"})
	if err != nil {
		t.Fatal(err)
	}
	record := awaitGroup(t, a, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 2 })
	if record.Messages[1].ReplyToMessageID != "group-original" {
		t.Fatal("group reply reference was lost")
	}
}
