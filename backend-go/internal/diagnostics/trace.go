package diagnostics

import (
	_ "embed"
	"net"
	"sync"
	"time"
)

// All elapsed values use this process's monotonic clock. No clocks are subtracted across PCs.
type Phase struct {
	Stage      string  `json:"stage"`
	ElapsedMs  float64 `json:"elapsedMs"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}

type Trace struct {
	Mu              sync.Mutex `json:"-"`
	EventID         string     `json:"eventId"`
	Kind            string     `json:"kind"`
	Direction       string     `json:"direction"`
	Transport       string     `json:"transport"`
	Target          string     `json:"target"`
	LocalAddress    string     `json:"localAddress,omitempty"`
	RemoteAddress   string     `json:"remoteAddress,omitempty"`
	ConnectionAgeMs float64    `json:"connectionAgeMs"`
	Reused          bool       `json:"reused"`
	Attempts        []string   `json:"peerAddressesTried"`
	Retries         int        `json:"retries"`
	Phases          []Phase    `json:"phases"`
	Errors          []string   `json:"errors"`
	Start           time.Time  `json:"-"`
	Last            time.Time  `json:"-"`
	Limits          Limits     `json:"-"`
	DiskRecorded    bool       `json:"-"`
}

func (t *Trace) Mark(stage, detail string) {
	if t == nil {
		return
	}
	t.Mu.Lock()
	defer t.Mu.Unlock()
	now := time.Now()
	// Bound repeated outbox/WS observations for messages waiting a long time.
	if len(t.Phases) >= t.Limits.Phases {
		t.Phases = append(t.Phases[:1], t.Phases[len(t.Phases)-(t.Limits.Phases-2):]...)
	}
	t.Phases = append(t.Phases, Phase{stage, float64(now.Sub(t.Start).Microseconds()) / 1000, float64(now.Sub(t.Last).Microseconds()) / 1000, detail})
	t.Last = now
}

func (t *Trace) Failure(err error) {
	if t == nil || err == nil {
		return
	}
	t.Mu.Lock()
	defer t.Mu.Unlock()
	t.Errors = append(t.Errors, err.Error())
	if len(t.Errors) > t.Limits.Errors {
		t.Errors = t.Errors[len(t.Errors)-t.Limits.Errors:]
	}
}

func (t *Trace) Attempt(addr string, retry bool) {
	if t == nil {
		return
	}
	t.Mu.Lock()
	t.Attempts = append(t.Attempts, addr)
	if retry {
		t.Retries++
	}
	t.Mu.Unlock()
}

func (t *Trace) Connection(conn net.Conn, createdAt time.Time, reused bool) {
	t.SocketAddresses(conn)
	if t == nil {
		return
	}
	t.Mu.Lock()
	t.ConnectionAgeMs = float64(time.Since(createdAt).Microseconds()) / 1000
	t.Reused = reused
	t.Mu.Unlock()
}

func (t *Trace) SocketAddresses(conn net.Conn) {
	if t == nil || conn == nil {
		return
	}
	local, remote := conn.LocalAddr().String(), conn.RemoteAddr().String()
	t.Mu.Lock()
	t.LocalAddress = local
	t.RemoteAddress = remote
	t.Mu.Unlock()
}
