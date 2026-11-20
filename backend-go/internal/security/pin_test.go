package security

import (
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestSharedPinUsesDedicatedPinnedTLSChannel(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	ctx, err := a.manager.ClearContext(b.self.ID)
	if err != nil {
		t.Fatal(err)
	}
	req := domain.PinRequest{Kind: "shared-pin", Version: 1, Operation: strings.Repeat("a", 32), Original: strings.Repeat("b", 64), MessageID: "message-1", Scope: "direct", Conversation: domain.DirectPinConversation(ctx.Owner, ctx.Remote), Actor: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing, GroupRevision: "0", Counter: "1", Active: true}
	called := make(chan domain.ClearContext, 1)
	b.manager.PinHandler = func(receiver domain.ClearContext, got domain.PinRequest) (domain.PinReply, error) {
		if got != req {
			t.Errorf("request changed: %+v", got)
		}
		called <- receiver
		return domain.PinReply{Request: got, Result: "applied"}, nil
	}
	done := make(chan domain.PinReply, 1)
	failure := make(chan error, 1)
	go func() {
		reply, e := a.manager.ExchangePin(req)
		if e != nil {
			failure <- e
			return
		}
		done <- reply
	}()
	select {
	case reply := <-done:
		if reply.Request != req || reply.Result != "applied" {
			t.Fatalf("unexpected pin acknowledgement: %+v", reply)
		}
	case e := <-failure:
		t.Fatal(e)
	case <-time.After(5 * time.Second):
		t.Fatal("dedicated shared-pin channel did not complete")
	}
	select {
	case receiver := <-called:
		if receiver.Owner != req.Recipient || receiver.Remote != req.Actor || receiver.Pairing != req.Pairing {
			t.Fatalf("pin was not bound to paired identities: %+v", receiver)
		}
	case <-time.After(time.Second):
		t.Fatal("pin handler was not reached")
	}
}
