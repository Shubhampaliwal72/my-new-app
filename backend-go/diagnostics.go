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
	mu              sync.Mutex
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
	start           time.Time
	last            time.Time
	diskRecorded    bool
}
type ClientObservation struct {
	EventID    string  `json:"eventId"`
	Source     string  `json:"source"`
	Stage      string  `json:"stage"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}
type DiagnosticLog struct {
	mu           sync.Mutex
	traces       []*DiagnosticTrace
	observations []ClientObservation
}

func (d *DiagnosticLog) begin(id, kind, direction, transport, target string) *DiagnosticTrace {
	now := time.Now()
	if id == "" {
		id = fmt.Sprintf("trace-%d", now.UnixNano())
	}
	t := &DiagnosticTrace{EventID: id, Kind: kind, Direction: direction, Transport: transport, Target: target, start: now, last: now, Phases: []DiagnosticPhase{}, Attempts: []string{}, Errors: []string{}}
	d.mu.Lock()
	d.traces = append(d.traces, t)
	if len(d.traces) > 20 {
		d.traces = d.traces[len(d.traces)-20:]
	}
	d.mu.Unlock()
	return t
}
func (t *DiagnosticTrace) mark(stage, detail string) {
	if t == nil {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	now := time.Now()
	// Bound repeated outbox/WS observations for messages waiting a long time.
	if len(t.Phases) >= 120 {
		t.Phases = append(t.Phases[:1], t.Phases[len(t.Phases)-118:]...)
	}
	t.Phases = append(t.Phases, DiagnosticPhase{stage, float64(now.Sub(t.start).Microseconds()) / 1000, float64(now.Sub(t.last).Microseconds()) / 1000, detail})
	t.last = now
}
func (t *DiagnosticTrace) failure(err error) {
	if t == nil || err == nil {
		return
	}
	t.mu.Lock()
	defer t.mu.Unlock()
	t.Errors = append(t.Errors, err.Error())
	if len(t.Errors) > 10 {
		t.Errors = t.Errors[len(t.Errors)-10:]
	}
}
func (t *DiagnosticTrace) attempt(addr string, retry bool) {
	if t == nil {
		return
	}
	t.mu.Lock()
	t.Attempts = append(t.Attempts, addr)
	if retry {
		t.Retries++
	}
	t.mu.Unlock()
}
func (t *DiagnosticTrace) connection(pc *PooledConn, reused bool) {
	t.socketAddresses(pc.conn)
	if t == nil {
		return
	}
	t.mu.Lock()
	t.ConnectionAgeMs = float64(time.Since(pc.createdAt).Microseconds()) / 1000
	t.Reused = reused
	t.mu.Unlock()
}
func (d *DiagnosticLog) traceFor(payload interface{}) *DiagnosticTrace {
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
	d.mu.Lock()
	defer d.mu.Unlock()
	for i := len(d.traces) - 1; i >= 0; i-- {
		t := d.traces[i]
		if t.EventID == id && t.Direction == direction && (transport == "" || t.Transport == transport) {
			return t
		}
	}
	return nil
}
func (d *DiagnosticLog) snapshot() []json.RawMessage {
	d.mu.Lock()
	traces := append([]*DiagnosticTrace{}, d.traces...)
	d.mu.Unlock()
	result := make([]json.RawMessage, 0, len(traces))
	for _, t := range traces {
		t.mu.Lock()
		b, _ := json.Marshal(t)
		t.mu.Unlock()
		result = append(result, b)
	}
	return result
}
func (d *DiagnosticLog) clientSnapshot() []ClientObservation {
	d.mu.Lock()
	defer d.mu.Unlock()
	return append([]ClientObservation{}, d.observations...)
}
func (d *DiagnosticLog) observe(w http.ResponseWriter, r *http.Request) {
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
	d.mu.Lock()
	d.observations = append(d.observations, o)
	if len(d.observations) > 100 {
		d.observations = d.observations[len(d.observations)-100:]
	}
	d.mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

// wsDiagnosticFrame preserves the existing channel capacities and nonblocking/drop behavior.
type wsDiagnosticFrame struct {
	data  []byte
	trace *DiagnosticTrace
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

func (t *DiagnosticTrace) socketAddresses(conn net.Conn) {
	if t == nil || conn == nil {
		return
	}
	local, remote := conn.LocalAddr().String(), conn.RemoteAddr().String()
	t.mu.Lock()
	t.LocalAddress = local
	t.RemoteAddress = remote
	t.mu.Unlock()
}

func (d *DiagnosticLog) snapshotWithInterfaces(adapters []map[string]interface{}) []json.RawMessage {
	rows := d.snapshot()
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
