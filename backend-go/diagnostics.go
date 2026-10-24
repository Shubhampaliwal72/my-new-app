package main

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"net"
	"net/http"
	"sync"
	"time"
)

// All elapsed values use this process's monotonic clock. No clocks are subtracted across PCs.
type DiagnosticPhase struct {
	Stage      string  `json:"stage"`
	ElapsedMs  float64 `json:"elapsedMs"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}
type DiagnosticTrace struct {
	Mu              sync.Mutex        `json:"-"`
	EventID         string            `json:"eventId"`
	Kind            string            `json:"kind"`
	Direction       string            `json:"direction"`
	Transport       string            `json:"transport"`
	Target          string            `json:"target"`
	LocalAddress    string            `json:"localAddress,omitempty"`
	RemoteAddress   string            `json:"remoteAddress,omitempty"`
	ConnectionAgeMs float64           `json:"connectionAgeMs"`
	Reused          bool              `json:"reused"`
	Attempts        []string          `json:"peerAddressesTried"`
	Retries         int               `json:"retries"`
	Phases          []DiagnosticPhase `json:"phases"`
	Errors          []string          `json:"errors"`
	Start           time.Time         `json:"-"`
	Last            time.Time         `json:"-"`
	DiskRecorded    bool              `json:"-"`
}
type ClientObservation struct {
	EventID    string  `json:"eventId"`
	Source     string  `json:"source"`
	Stage      string  `json:"stage"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}
type DiagnosticLog struct {
	Mu           sync.Mutex          `json:"-"`
	Traces       []*DiagnosticTrace  `json:"-"`
	Observations []ClientObservation `json:"-"`
}

func (d *DiagnosticLog) Begin(id, kind, direction, transport, target string) *DiagnosticTrace {
	now := time.Now()
	if id == "" {
		id = fmt.Sprintf("trace-%d", now.UnixNano())
	}
	t := &DiagnosticTrace{EventID: id, Kind: kind, Direction: direction, Transport: transport, Target: target, Start: now, Last: now, Phases: []DiagnosticPhase{}, Attempts: []string{}, Errors: []string{}}
	d.Mu.Lock()
	d.Traces = append(d.Traces, t)
	if len(d.Traces) > 20 {
		d.Traces = d.Traces[len(d.Traces)-20:]
	}
	d.Mu.Unlock()
	return t
}
func (t *DiagnosticTrace) Mark(stage, detail string) {
	if t == nil {
		return
	}
	t.Mu.Lock()
	defer t.Mu.Unlock()
	now := time.Now()
	// Bound repeated outbox/WS observations for messages waiting a long time.
	if len(t.Phases) >= 120 {
		t.Phases = append(t.Phases[:1], t.Phases[len(t.Phases)-118:]...)
	}
	t.Phases = append(t.Phases, DiagnosticPhase{stage, float64(now.Sub(t.Start).Microseconds()) / 1000, float64(now.Sub(t.Last).Microseconds()) / 1000, detail})
	t.Last = now
}
func (t *DiagnosticTrace) Failure(err error) {
	if t == nil || err == nil {
		return
	}
	t.Mu.Lock()
	defer t.Mu.Unlock()
	t.Errors = append(t.Errors, err.Error())
	if len(t.Errors) > 10 {
		t.Errors = t.Errors[len(t.Errors)-10:]
	}
}
func (t *DiagnosticTrace) Attempt(addr string, retry bool) {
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
func (t *DiagnosticTrace) Connection(pc *PooledConn, reused bool) {
	t.SocketAddresses(pc.Conn)
	if t == nil {
		return
	}
	t.Mu.Lock()
	t.ConnectionAgeMs = float64(time.Since(pc.CreatedAt).Microseconds()) / 1000
	t.Reused = reused
	t.Mu.Unlock()
}
func (d *DiagnosticLog) TraceFor(payload interface{}) *DiagnosticTrace {
	var id, direction, transport string
	switch v := payload.(type) {
	case *MessagePayload:
		id = v.DiagnosticID
		if id == "" {
			id = v.ID
		}
		direction = "receiver"
		if v.Outgoing {
			direction = "sender"
		}
		transport = "TCP"
	case map[string]interface{}:
		id, _ = v["diagnosticId"].(string)
		direction = "receiver"
		transport, _ = v["diagnosticTransport"].(string)
	}
	if id == "" {
		return nil
	}
	d.Mu.Lock()
	defer d.Mu.Unlock()
	for i := len(d.Traces) - 1; i >= 0; i-- {
		t := d.Traces[i]
		if t.EventID == id && t.Direction == direction && (transport == "" || t.Transport == transport) {
			return t
		}
	}
	return nil
}
func (d *DiagnosticLog) Snapshot() []json.RawMessage {
	d.Mu.Lock()
	traces := append([]*DiagnosticTrace{}, d.Traces...)
	d.Mu.Unlock()
	result := make([]json.RawMessage, 0, len(traces))
	for _, t := range traces {
		t.Mu.Lock()
		b, _ := json.Marshal(t)
		t.Mu.Unlock()
		result = append(result, b)
	}
	return result
}
func (d *DiagnosticLog) ClientSnapshot() []ClientObservation {
	d.Mu.Lock()
	defer d.Mu.Unlock()
	return append([]ClientObservation{}, d.Observations...)
}
func (d *DiagnosticLog) Observe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", 405)
		return
	}
	var o ClientObservation
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&o); err != nil {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	if o.DurationMs < 0 || o.EventID == "" || len(o.EventID) > 200 || len(o.Detail) > 2000 {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	d.Mu.Lock()
	d.Observations = append(d.Observations, o)
	if len(d.Observations) > 100 {
		d.Observations = d.Observations[len(d.Observations)-100:]
	}
	d.Mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

// wsDiagnosticFrame preserves the existing channel capacities and nonblocking/drop behavior.
type wsDiagnosticFrame struct {
	Data  []byte           `json:"-"`
	Trace *DiagnosticTrace `json:"-"`
}

//go:embed app-config.json
var applicationConfigJSON []byte

func applicationName() string {
	var config struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(applicationConfigJSON, &config); err != nil || config.Name == "" {
		panic("invalid embedded app-config.json")
	}
	return config.Name
}

func (t *DiagnosticTrace) SocketAddresses(conn net.Conn) {
	if t == nil || conn == nil {
		return
	}
	local, remote := conn.LocalAddr().String(), conn.RemoteAddr().String()
	t.Mu.Lock()
	t.LocalAddress = local
	t.RemoteAddress = remote
	t.Mu.Unlock()
}

func (d *DiagnosticLog) SnapshotWithInterfaces(adapters []map[string]interface{}) []json.RawMessage {
	rows := d.Snapshot()
	for i, row := range rows {
		var data map[string]interface{}
		_ = json.Unmarshal(row, &data)
		local, _ := data["localAddress"].(string)
		ip, _, _ := net.SplitHostPort(local)
		if ip != "" {
			data["socketInterface"] = "unknown"
			for _, adapter := range adapters {
				if adapter["ip"] == ip {
					data["socketInterface"] = adapter["name"]
					break
				}
			}
		}
		rows[i], _ = json.Marshal(data)
	}
	return rows
}
