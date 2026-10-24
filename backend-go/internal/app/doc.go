// Package app exposes the HTTP-facing facade through consumer-owned service interfaces.
// It owns orchestration, not sockets, filesystem I/O, or concrete service construction.
// Legacy repository views keep existing lock scopes; no new lock spans I/O here.
package app
