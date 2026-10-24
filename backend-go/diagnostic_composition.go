package main

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
)

type DiagnosticLog = diagnostics.Log
type DiagnosticTrace = diagnostics.Trace
type DiagnosticPhase = diagnostics.Phase
type ClientObservation = diagnostics.ClientObservation

func newDiagnosticLog() *DiagnosticLog {
	return diagnostics.New(diagnostics.Limits{Traces: config.TraceCapacity, Phases: config.TracePhaseCapacity, Errors: config.TraceErrorCapacity, Observations: config.ObservationCapacity, BodyBytes: config.ObservationBodyLimit, EventIDBytes: 200, DetailBytes: 2000})
}
