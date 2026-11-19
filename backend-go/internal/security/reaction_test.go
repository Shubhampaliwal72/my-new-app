package security

import (
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestSharedReactionUsesDedicatedPinnedTLSChannel(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	ctx, err := a.manager.ClearContext(b.self.ID)
	if err != nil {
		t.Fatal(err)
	}
	req := domain.ReactionRequest{Kind: "message-reaction", Version: 1, Operation: strings.Repeat("a", 32), Original: strings.Repeat("b", 64), MessageID: "message-1", Scope: "direct", Conversation: domain.DirectReactionConversation(ctx.Owner, ctx.Remote), Actor: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing, GroupRevision: "0", Counter: "1", Emoji: "👍", Active: true}
	called := make(chan domain.ClearContext, 1)
	b.manager.ReactionHandler = func(receiver domain.ClearContext, got domain.ReactionRequest) (domain.ReactionReply, error) {
		if got != req {
			t.Errorf("request changed: %+v", got)
		}
		called <- receiver
		return domain.ReactionReply{Request: got, Result: "applied"}, nil
	}
	done := make(chan domain.ReactionReply, 1)
	failure := make(chan error, 1)
	go func() {
		reply, e := a.manager.ExchangeReaction(req)
		if e != nil {
			failure <- e
			return
		}
		done <- reply
	}()
	select {
	case reply := <-done:
		if reply.Request != req || reply.Result != "applied" {
			t.Fatalf("unexpected acknowledgement: %+v", reply)
		}
	case e := <-failure:
		t.Fatal(e)
	case <-time.After(5 * time.Second):
		t.Fatal("dedicated reaction channel did not complete")
	}
	select {
	case receiver := <-called:
		if receiver.Owner != req.Recipient || receiver.Remote != req.Actor || receiver.Pairing != req.Pairing {
			t.Fatalf("reaction was not bound to the paired identities: %+v", receiver)
		}
	case <-time.After(time.Second):
		t.Fatal("reaction handler was not reached")
	}
}
