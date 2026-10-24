// Package netinfo owns OS interface selection and pure address/self checks.
// It must not own peers, messages, files or discovery sockets. Watcher.Run is
// blocking: its caller owns the goroutine and cancels it with the supplied context.
package netinfo
