// Package httpapi owns routing, request decoding, response encoding and CORS.
// Handlers call only app.Service and never access repositories, sockets or pools.
// No memory locks or background goroutines are owned by this package.
package httpapi
