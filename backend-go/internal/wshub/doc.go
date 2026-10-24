// Package wshub owns RFC6455 framing, STOMP parsing and client pumps.
// Its bus subscription replaces the old 512-entry hub queue directly; it must not
// insert an extra queue, change topic routing or forward typing over peer TCP.
// Lock order remains Hub.Mu -> Client.SubsMu; writes belong to each client's pump.
package wshub
