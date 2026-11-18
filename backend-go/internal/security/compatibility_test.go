package security

import (
	"crypto/tls"
	"fmt"
	"net"
	"strings"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func TestConnectionFailureClassifiesEvidenceWithoutApprovingOrDowngrading(t *testing.T) {
	a, b := newFixture(t), newFixture(t)
	for _, omitALPN := range []bool{false, true} {
		t.Run(fmt.Sprint("omit-ALPN-", omitALPN), func(t *testing.T) {
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			offers := make(chan []string, 1)
			done := make(chan struct{})
			go func() {
				defer close(done)
				raw, err := listener.Accept()
				if err != nil {
					return
				}
				defer raw.Close()
				_ = raw.SetDeadline(time.Now().Add(time.Second))
				config := b.manager.tlsConfig(PairProtocol, "")
				config.GetConfigForClient = func(h *tls.ClientHelloInfo) (*tls.Config, error) {
					offers <- append([]string(nil), h.SupportedProtos...)
					if !omitALPN {
						return nil, fmt.Errorf("fixture unsupported protocol")
					}
					fallback := b.manager.tlsConfig(PairProtocol, "")
					fallback.NextProtos, fallback.VerifyConnection = nil, nil
					return fallback, nil
				}
				_ = tls.Server(raw, config).Handshake()
			}()
			defer func() { _ = listener.Close(); <-done }()
			conn, err := a.manager.client(listener.Addr().String(), PairProtocol, "", time.Second)
			if err == nil {
				conn.Close()
				t.Fatal("unsupported peer established a secure session")
			}
			if domain.DeliveryErrorCode(err) != "SECURE_CONNECTION_FAILED" {
				t.Fatal("handshake refusal mislabeled offline", err)
			}
			if offered := <-offers; len(offered) != 1 || offered[0] != PairProtocol {
				t.Fatal("offered a legacy fallback", offered)
			}
			if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
				t.Fatal("compatibility test created trust")
			}
		})
	}
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	address := closed.Addr().String()
	closed.Close()
	if _, err := a.manager.client(address, PairProtocol, "", time.Second); domain.DeliveryErrorCode(err) != "CONNECTION_UNAVAILABLE" {
		t.Fatal("TCP refusal confused with a negotiated protocol", err)
	}
	// Refusals must not poison later explicit pairing/current-version traffic.
	pair(t, a, b)
	conn, err := a.manager.Dial(b.self.ID, b.self.ID, time.Second)
	if err != nil {
		t.Fatal(err)
	}
	conn.Close()
}

func TestPairingCompatibilityFailureShowsRecoveryWithoutSavingApproval(t *testing.T) {
	for _, scenario := range []string{"handshake", "future-reply"} {
		t.Run(scenario, func(t *testing.T) {
			a, b := newFixture(t), newFixture(t)
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			done := make(chan struct{})
			go func() {
				defer close(done)
				raw, err := listener.Accept()
				if err != nil {
					return
				}
				defer raw.Close()
				_ = raw.SetDeadline(time.Now().Add(time.Second))
				config := b.manager.tlsConfig(PairProtocol, "")
				if scenario == "handshake" {
					config.GetConfigForClient = func(*tls.ClientHelloInfo) (*tls.Config, error) { return nil, fmt.Errorf("unsupported pairing fixture") }
				}
				conn := tls.Server(raw, config)
				if conn.Handshake() != nil {
					return
				}
				var remote hello
				if readControl(conn, &remote) == nil {
					_ = writeControl(conn, hello{Version: 999})
				}
			}()
			defer func() { _ = listener.Close(); <-done }()
			address := listener.Addr().String()
			if err := a.manager.StartPair(address); err != nil {
				t.Fatal(err)
			}
			await(t, func() bool {
				a.manager.mu.Lock()
				defer a.manager.mu.Unlock()
				s := a.manager.sessions[address]
				return s != nil && s.State == "failed" && strings.Contains(s.Error, "compatible updated Lymora builds")
			})
			if a.manager.Trusted(b.manager.Identity.ID) || b.manager.Trusted(a.manager.Identity.ID) {
				t.Fatal("failed compatibility check saved approval")
			}
		})
	}
}
