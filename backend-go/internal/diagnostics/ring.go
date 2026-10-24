package diagnostics

import (
	_ "embed"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

type Log struct {
	Limits       Limits              `json:"-"`
	Mu           sync.Mutex          `json:"-"`
	Traces       []*Trace            `json:"-"`
	Observations []ClientObservation `json:"-"`
}

func (d *Log) Begin(id, kind, direction, transport, target string) *Trace {
	now := time.Now()
	if id == "" {
		id = fmt.Sprintf("trace-%d", now.UnixNano())
	}
	t := &Trace{Limits: d.Limits, EventID: id, Kind: kind, Direction: direction, Transport: transport, Target: target, Start: now, Last: now, Phases: []Phase{}, Attempts: []string{}, Errors: []string{}}
	d.Mu.Lock()
	d.Traces = append(d.Traces, t)
	if len(d.Traces) > d.Limits.Traces {
		d.Traces = d.Traces[len(d.Traces)-d.Limits.Traces:]
	}
	d.Mu.Unlock()
	return t
}

func (d *Log) TraceFor(payload interface{}) *Trace {
	var id, direction, transport string
	switch v := payload.(type) {
	case *domain.MessagePayload:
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

func (d *Log) Lookup(payload interface{}) domain.Trace { return d.TraceFor(payload) }
