package security

import (
	"crypto/tls"
	"fmt"
	"net"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestSharedDeleteUsesDedicatedPinnedTLSChannel(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	ctx, err := a.manager.ClearContext(b.self.ID)
	if err != nil {
		t.Fatal(err)
	}
	request := domain.DeleteRequest{Kind: "author-delete", Version: 1, Operation: "11111111111111111111111111111111", Attempt: "22222222222222222222222222222222", Sender: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing, Original: "3333333333333333333333333333333333333333333333333333333333333333", Scope: "direct", GroupRevision: "0"}
	called := make(chan domain.ClearContext, 1)
	b.manager.DeleteHandler = func(receiver domain.ClearContext, req domain.DeleteRequest) (domain.DeleteReply, error) {
		if req != request {
			t.Errorf("received another request: %+v", req)
		}
		called <- receiver
		return domain.DeleteReply{Request: req, Result: "applied"}, nil
	}
	done := make(chan domain.DeleteReply, 1)
	fail := make(chan error, 1)
	go func() {
		reply, exchangeErr := a.manager.ExchangeDelete(request)
		if exchangeErr != nil {
			fail <- exchangeErr
			return
		}
		done <- reply
	}()
	select {
	case reply := <-done:
		if reply.Result != "applied" || reply.Request != request {
			t.Fatalf("wrong exact-attempt response: %+v", reply)
		}
	case err := <-fail:
		t.Fatal(err)
	case <-time.After(5 * time.Second):
		t.Fatal("dedicated delete channel did not complete")
	}
	select {
	case receiver := <-called:
		if receiver.Owner != request.Recipient || receiver.Remote != request.Sender || receiver.Pairing != request.Pairing {
			t.Fatalf("channel did not bind current paired identities: %+v", receiver)
		}
	case <-time.After(time.Second):
		t.Fatal("delete handler not reached")
	}
}

func TestSharedDeleteOlderProtocolFailureOffersNoLegacyFallback(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()
	offers := make(chan []string, 1)
	done := make(chan struct{})
	go func() {
		defer close(done)
		raw, acceptErr := listener.Accept()
		if acceptErr != nil {
			return
		}
		defer raw.Close()
		config := b.manager.tlsConfig(DataProtocol, a.manager.Identity.ID)
		config.GetConfigForClient = func(hello *tls.ClientHelloInfo) (*tls.Config, error) {
			offers <- append([]string(nil), hello.SupportedProtos...)
			return b.manager.tlsConfig(DataProtocol, a.manager.Identity.ID), nil
		}
		_ = tls.Server(raw, config).Handshake()
	}()
	a.manager.mu.Lock()
	for id, saved := range a.manager.contacts {
		if saved.DeviceID == b.manager.Identity.ID {
			saved.Address = listener.Addr().String()
			a.manager.contacts[id] = saved
		}
	}
	a.manager.hints[b.manager.Identity.ID] = listener.Addr().String()
	a.manager.mu.Unlock()
	ctx, err := a.manager.ClearContext(b.self.ID)
	if err != nil {
		t.Fatal(err)
	}
	req := domain.DeleteRequest{Kind: "author-delete", Version: 1, Operation: fmt.Sprintf("%032x", 1), Attempt: fmt.Sprintf("%032x", 2), Sender: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing, Original: fmt.Sprintf("%064x", 3), Scope: "direct", GroupRevision: "0"}
	if _, err = a.manager.ExchangeDelete(req); err == nil || domain.DeliveryErrorCode(err) != "SECURE_CONNECTION_FAILED" {
		t.Fatalf("older peer did not fail closed: %v", err)
	}
	select {
	case protocol := <-offers:
		if len(protocol) != 1 || protocol[0] != DeleteProtocol {
			t.Fatalf("delete offered legacy fallback: %v", protocol)
		}
	case <-time.After(time.Second):
		t.Fatal("older peer did not receive a delete-only ALPN offer")
	}
	_ = listener.Close()
	<-done
}
