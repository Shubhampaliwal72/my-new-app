package security

import (
	"crypto/tls"
	"fmt"
	"net"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestControlUnsupportedPeerNeverFallsBackToDataOrPlaintext(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	pair(t, a, b)
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	var workers sync.WaitGroup
	offers := make(chan []string, 8)
	done := make(chan struct{})
	go func() {
		defer close(done)
		for {
			raw, e := l.Accept()
			if e != nil {
				return
			}
			workers.Add(1)
			go func() {
				defer workers.Done()
				defer raw.Close()
				_ = raw.SetDeadline(time.Now().Add(time.Second))
				config := b.manager.tlsConfig(DataProtocol, a.manager.Identity.ID)
				config.GetConfigForClient = func(h *tls.ClientHelloInfo) (*tls.Config, error) {
					offers <- append([]string(nil), h.SupportedProtos...)
					return nil, fmt.Errorf("old peer does not support control")
				}
				_ = tls.Server(raw, config).Handshake()
			}()
		}
	}()
	defer func() { _ = l.Close(); <-done; workers.Wait() }()
	if err = a.manager.recordEndpoint(b.manager.Identity.ID, l.Addr().String()); err != nil {
		t.Fatal(err)
	}
	ctx, err := a.manager.ClearContext(b.self.ID)
	if err != nil {
		t.Fatal(err)
	}
	id, _ := domain.ClearID()
	r := domain.ClearRequest{Kind: "clear-conversation", Version: 1, Action: "prepare", ID: id, Sequence: "1", Sender: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing}
	if _, err = a.manager.ExchangeClear(ctx, r); err == nil {
		t.Fatal("unsupported peer reported a prepared scope")
	}
	select {
	case protocols := <-offers:
		if len(protocols) != 1 || protocols[0] != ControlProtocol {
			t.Fatal("unexpected fallback", protocols)
		}
	default:
		t.Fatal("no authenticated control attempt observed")
	}
	select {
	case protocols := <-offers:
		t.Fatal("extra fallback connection attempted", protocols)
	default:
	}
}
