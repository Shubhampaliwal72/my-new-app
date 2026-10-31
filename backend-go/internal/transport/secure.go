package transport

import (
	"net"
	"time"
)

// Production always sets Security in cmd/messenger. The nil path is retained
// only for isolated legacy characterization fixtures, never a runtime fallback.
func (t *Service) dial(target, address string, timeout time.Duration) (net.Conn, error) {
	if t.Security != nil {
		return t.Security.Dial(target, address, timeout)
	}
	return net.DialTimeout("tcp", address, timeout)
}
