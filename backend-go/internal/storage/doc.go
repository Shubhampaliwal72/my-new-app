// Package storage owns the JSON repository and debounced atomic file writer.
// It does not construct discovery, transport or WebSocket implementations.
//
// The legacy memory view deliberately retains pointer aliasing. Lock order in
// pruning is State.Mu -> pool lock -> connection lock; this known defect must
// remain until Step 3. Writer snapshots release State.Mu before disk I/O.
package storage
