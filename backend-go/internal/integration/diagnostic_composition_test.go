package integration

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

func newCollector(cfg Config, store *Store, udp *UDPDiscovery, tcp *TCPMessaging, hub *WSHub) *diagnostics.Collector {
	return &diagnostics.Collector{Ports: diagnostics.Ports{HTTPPort: cfg.HTTPPort, TCPPort: cfg.TCPPort, DiscoveryPort: cfg.DiscoveryPort}, Store: store, Discovery: udp, Pool: tcp.Pool, Transport: tcp.Transport, Hub: hub, Log: diagnosticForStore(store), Adapters: getAllAdapters}
}
