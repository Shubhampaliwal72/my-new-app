package transport

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/security"
	"net"
	"strconv"
	"time"
)

// Prober is stateless so discovery can probe before the TCP listener is started.
type Prober struct{ Security *security.Manager }

func (p Prober) ProbeTCP(ip string, port int, timeout time.Duration, self *domain.Peer, instanceID string) (bool, string) {
	if p.Security != nil {
		return p.Security.Probe(net.JoinHostPort(ip, strconv.Itoa(port)), timeout)
	}
	return ProbeTCP(ip, port, timeout, self, instanceID)
}
