// Package diagnostics owns bounded local traces and observations. It imports no
// service implementations and never infers one-way timing between process clocks.
// Ring membership is protected by Log.Mu; each trace has its own mutex. Snapshot
// copies the trace pointers before locking individual traces, preserving order.
package diagnostics
