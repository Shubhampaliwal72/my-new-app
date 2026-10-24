// Package discovery owns UDP presence, peer learning and discovery strategies.
// It imports no transport, messaging or WebSocket implementation. Peer stores,
// probes, prewarming and topic publication are consumer-defined interfaces.
// TelemetryMu is released before datagram writes. Legacy peer mutation uses the
// repository's existing state mutex; network probes run after releasing it.
package discovery
