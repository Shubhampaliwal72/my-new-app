package transport

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// Prober is stateless so discovery can probe before the TCP listener is started.
type Prober struct{}

func (Prober) ProbeTCP(ip string, port int, timeout time.Duration, self *domain.Peer, instanceID string) (bool, string) {
	return ProbeTCP(ip, port, timeout, self, instanceID)
}
