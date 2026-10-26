package integration

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func awaitGroup(t *testing.T, store *Store, id string, condition func(domain.GroupRecord) bool) domain.GroupRecord {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		if group, ok := store.GetGroupRecord(id); ok && condition(group) {
			return group
		}
		time.Sleep(time.Millisecond)
	}
	group, _ := store.GetGroupRecord(id)
	t.Fatalf("group condition not reached: %+v", group)
	return group
}
func TestSharedGroupThreeDevicesAndMemberReply(t *testing.T) {
	a, ta, ua, ha, _ := setupTestInstance(t)
	defer ta.Stop()
	b, tb, _, _, _ := setupTestInstance(t)
	defer tb.Stop()
	c, tc, _, _, _ := setupTestInstance(t)
	defer tc.Stop()
	for i, store := range []*Store{a, b, c} {
		store.ProfileMu.Lock()
		store.Profile.DisplayName = fmt.Sprintf("Group device %d", i)
		store.Profile.Hostname = fmt.Sprintf("GROUP-%d", i)
		store.ProfileMu.Unlock()
	}
	for _, store := range []*Store{a, b, c} {
		for _, peer := range []*Store{a, b, c} {
			if store != peer {
				store.UpsertPeer(peer.GetSelfPeer())
			}
		}
	}
	handler := newHTTPHandler(ta.Cfg, a, ua, ta, ha)
	create := httptest.NewRecorder()
	definition, _ := json.Marshal(domain.CreateGroupRequest{Name: "LAN team", Members: []string{b.GetSelfPeer().ID, c.GetSelfPeer().ID}})
	handler.ServeHTTP(create, httptest.NewRequest("POST", "/api/groups", strings.NewReader(string(definition))))
	if create.Code != 200 {
		t.Fatalf("create: %d %s", create.Code, create.Body.String())
	}
	var group domain.GroupView
	if err := json.Unmarshal(create.Body.Bytes(), &group); err != nil {
		t.Fatal(err)
	}
	for _, store := range []*Store{b, c} {
		awaitGroup(t, store, group.ID, func(g domain.GroupRecord) bool { return len(g.Group.Members) == 3 })
	}
	awaitGroup(t, a, group.ID, func(g domain.GroupRecord) bool {
		for _, m := range g.Outbox {
			if m.Status != "DELIVERED" {
				return false
			}
		}
		return true
	})
	msg, err := ta.Service.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-first", Body: "Hello everyone\nSecond line"})
	if err != nil {
		t.Fatal(err)
	}
	awaitGroup(t, a, group.ID, func(g domain.GroupRecord) bool {
		return len(g.Messages) == 1 && g.Messages[0].Status == "DELIVERED" && len(g.Messages[0].Deliveries) == 2
	})
	for _, store := range []*Store{b, c} {
		awaitGroup(t, store, group.ID, func(g domain.GroupRecord) bool {
			return len(g.Messages) == 1 && g.Messages[0].Body == msg.Body && !g.Messages[0].Outgoing
		})
	}
	if _, err = tb.Service.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-reply", Body: "Reply from a member"}); err != nil {
		t.Fatal(err)
	}
	for _, store := range []*Store{a, b, c} {
		awaitGroup(t, store, group.ID, func(g domain.GroupRecord) bool { return len(g.Messages) == 2 })
	}
	awaitGroup(t, b, group.ID, func(g domain.GroupRecord) bool { return g.Messages[1].Status == "DELIVERED" })
	if _, err = tb.Service.SendGroupMessage(group.ID, domain.GroupSendRequest{ID: "group-reply", Body: "Reply from a member"}); err != nil {
		t.Fatal(err)
	}
	for _, store := range []*Store{a, b, c} {
		g, _ := store.GetGroupRecord(group.ID)
		if len(g.Messages) != 2 {
			t.Fatal("repeated stable ID duplicated group message")
		}
		store.Mu.RLock()
		count := len(store.Messages)
		store.Mu.RUnlock()
		if count != 0 {
			t.Fatalf("group traffic leaked into direct chat history: %d", count)
		}
	}
	read := httptest.NewRecorder()
	handler.ServeHTTP(read, httptest.NewRequest("POST", "/api/groups/"+group.ID+"/read", nil))
	stored, _ := a.GetGroupRecord(group.ID)
	if read.Code != 200 || domain.GroupSummary(stored).Unread != 0 {
		t.Fatal("group read state not saved")
	}
	a.PersistenceWriter.FlushAtomic()
	loaded := &Store{DataFile: a.DataFile}
	loaded.LoadFromDisk()
	restored, ok := loaded.GetGroupRecord(group.ID)
	if !ok || len(restored.Messages) != 2 || len(restored.Outbox) != 4 {
		t.Fatalf("group history/outbox did not survive reload: %+v", restored)
	}
	// An arbitrary sender cannot post or change the immutable member list.
	attack := MessagePayload{ID: "attack", TCPPort: 45678, GroupEnvelope: &domain.GroupEnvelope{GroupID: group.ID, ActorID: "127.0.0.1:45678", RecipientID: stored.SelfID, Kind: "message", Message: &domain.GroupMessage{ID: "intrusion", GroupID: group.ID, SenderID: "127.0.0.1:45678", SenderName: "Unknown", Body: "bad", Timestamp: time.Now().UnixMilli()}}}
	if err = ta.Service.ReceiveGroupEnvelope(attack, "127.0.0.1", "127.0.0.1"); err == nil {
		t.Fatal("non-member group message accepted")
	}
	known, _ := b.GetGroupRecord(group.ID)
	changed := domain.CopyGroup(known.Group)
	changed.Name = "Changed without membership agreement"
	attack.TCPPort = a.GetSelfPeer().TCPPort
	attack.GroupEnvelope = &domain.GroupEnvelope{GroupID: group.ID, ActorID: group.OwnerID, RecipientID: known.SelfID, Kind: "invite", Definition: &changed}
	if err = tb.Service.ReceiveGroupEnvelope(attack, "127.0.0.1", "127.0.0.1"); err == nil {
		t.Fatal("conflicting invitation replaced an existing group")
	}
}
