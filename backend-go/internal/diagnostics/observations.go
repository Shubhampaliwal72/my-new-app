package diagnostics

import (
	_ "embed"
	"encoding/json"
	"net/http"
)

type ClientObservation struct {
	EventID    string  `json:"eventId"`
	Source     string  `json:"source"`
	Stage      string  `json:"stage"`
	DurationMs float64 `json:"durationMs"`
	Detail     string  `json:"detail,omitempty"`
}

func (d *Log) Observe(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", 405)
		return
	}
	var o ClientObservation
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, int64(d.Limits.BodyBytes))).Decode(&o); err != nil {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	if o.DurationMs < 0 || o.EventID == "" || len(o.EventID) > d.Limits.EventIDBytes || len(o.Detail) > d.Limits.DetailBytes {
		http.Error(w, "Invalid diagnostic observation", 400)
		return
	}
	d.Mu.Lock()
	d.Observations = append(d.Observations, o)
	if len(d.Observations) > d.Limits.Observations {
		d.Observations = d.Observations[len(d.Observations)-d.Limits.Observations:]
	}
	d.Mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}
