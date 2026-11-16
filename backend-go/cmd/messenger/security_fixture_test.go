package main

import (
	"context"
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/security"
)

type secureFixture struct {
	e           *engine
	handler     http.Handler
	stopNetwork func()
}
type securityReply struct {
	Sessions []struct {
		ID         string `json:"id"`
		State      string `json:"state"`
		Comparison string `json:"comparison"`
	} `json:"sessions"`
}

func securityFixture(t *testing.T, ports ...int) *secureFixture {
	t.Helper()
	ctx, cancel := context.WithCancel(context.Background())
	cfg := config.New("Lymora security test")
	cfg.DataDir = t.TempDir()
	cfg.TCPPort = 0
	if len(ports) > 0 {
		cfg.TCPPort = ports[0]
	}
	cfg.LocalToken = strings.Repeat("a", 64)
	e, err := wire(ctx, cfg)
	if err != nil {
		cancel()
		t.Fatal(err)
	}
	seed := make([]byte, 32)
	if _, err := rand.Read(seed); err != nil {
		t.Fatal(err)
	}
	identity, err := security.NewIdentity(seed)
	if err != nil {
		t.Fatal(err)
	}
	if err = e.secure(identity); err != nil {
		t.Fatal(err)
	}
	e.wireMessaging()
	if err = e.network.Start(); err != nil {
		t.Fatal(err)
	}
	f := &secureFixture{e: e, handler: e.handler(ctx)}
	var stop sync.Once
	f.stopNetwork = func() {
		stop.Do(func() {
			e.network.Stop()
			if e.stopClear != nil {
				e.stopClear()
			}
		})
	}
	t.Cleanup(func() {
		cancel()
		f.stopNetwork()
		<-e.scheduleDone
		close(e.store.PersistenceWriter.StopCh)
		<-e.store.PersistenceWriter.DoneCh
	})
	return f
}
func (f *secureFixture) request(t *testing.T, method, path string, value interface{}) *httptest.ResponseRecorder {
	t.Helper()
	data, _ := json.Marshal(value)
	r := httptest.NewRequest(method, "http://127.0.0.1"+path, strings.NewReader(string(data)))
	r.Header.Set("Authorization", "Bearer "+f.e.cfg.LocalToken)
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, r)
	return w
}
func (f *secureFixture) action(t *testing.T, value map[string]string) {
	t.Helper()
	response := f.request(t, "POST", "/api/security", value)
	if response.Code != 200 {
		t.Fatalf("security action: %d %s", response.Code, response.Body.String())
	}
}
func (f *secureFixture) state(t *testing.T) securityReply {
	t.Helper()
	response := f.request(t, "GET", "/api/security", nil)
	var reply securityReply
	if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &reply) != nil {
		t.Fatal("invalid local security response")
	}
	return reply
}
func secureWait(t *testing.T, condition func() bool) {
	t.Helper()
	until := time.Now().Add(5 * time.Second)
	for !condition() {
		if time.Now().After(until) {
			t.Fatal("secure application condition timed out")
		}
		time.Sleep(5 * time.Millisecond)
	}
}
func pairFixtures(t *testing.T, a, b *secureFixture) {
	t.Helper()
	if a.e.security.Trusted(b.e.security.Identity.ID) && b.e.security.Trusted(a.e.security.Identity.ID) {
		return
	}
	a.e.store.UpsertPeer(b.e.store.GetSelfPeer())
	b.e.store.UpsertPeer(a.e.store.GetSelfPeer())
	a.action(t, map[string]string{"action": "pair", "target": b.e.store.GetSelfPeer().ID})
	var id string
	secureWait(t, func() bool {
		for _, as := range a.state(t).Sessions {
			for _, bs := range b.state(t).Sessions {
				if as.State == "compare" && bs.State == "compare" && as.Comparison == bs.Comparison {
					id = as.ID
					return true
				}
			}
		}
		return false
	})
	a.action(t, map[string]string{"action": "confirm", "id": id, "link": b.e.store.GetSelfPeer().ID})
	b.action(t, map[string]string{"action": "confirm", "id": id, "link": a.e.store.GetSelfPeer().ID})
	secureWait(t, func() bool {
		ap, bp := false, false
		for _, s := range a.state(t).Sessions {
			ap = ap || s.ID == id && s.State == "paired"
		}
		for _, s := range b.state(t).Sessions {
			bp = bp || s.ID == id && s.State == "paired"
		}
		return ap && bp
	})
}

func pairAllFixtures(t *testing.T, fixtures ...*secureFixture) {
	t.Helper()
	for i, a := range fixtures {
		for _, b := range fixtures[i+1:] {
			pairFixtures(t, a, b)
		}
	}
}
