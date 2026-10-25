package discovery

import "github.com/yourname/messenger-backend/internal/diagnostics"

// Kept as an inert compatibility capability for existing facade doubles.
// Typing is sent exclusively over TCP by the messaging coalescer.
func (u *Manager) SendDirectTyping(ip string, typing bool, target string, trace *diagnostics.Trace) {}
