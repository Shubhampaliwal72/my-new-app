package diagnostics

import (
	"github.com/yourname/messenger-backend/internal/domain"
)

type ClientObservation = domain.ClientObservation

func (d *Log) RecordObservation(o ClientObservation) bool {
	if o.DurationMs < 0 || o.EventID == "" || len(o.EventID) > d.Limits.EventIDBytes || len(o.Detail) > d.Limits.DetailBytes {
		return false
	}
	d.Mu.Lock()
	d.Observations = append(d.Observations, o)
	if len(d.Observations) > d.Limits.Observations {
		d.Observations = d.Observations[len(d.Observations)-d.Limits.Observations:]
	}
	d.Mu.Unlock()

	return true
}
