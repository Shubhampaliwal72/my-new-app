// Package transport owns TCP sockets, connection reuse, heartbeat and dispatch.
// It knows receivers and senders through interfaces, never concrete messaging or
// discovery implementations. ACK ordering and retry acceptance remain unchanged.
//
// Legacy lock order is pool.Mu -> connection.Mu for removal, with inverse order
// in heartbeat failure. Network transactions hold connection.Mu. These defects
// are retained for Step 3; new wiring must not add I/O under another lock.
package transport
