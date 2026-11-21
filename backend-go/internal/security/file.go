package security

import (
	"fmt"
	"net"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const FileProtocol = "lymora-file/2"

// OpenFileConnection negotiates only the explicit resumable protocol. It never
// retries using the legacy whole-file protocol.
func (m *Manager) OpenFileConnection(target, address string, timeout time.Duration) (net.Conn, error) {
	return m.dialApproved(target, address, FileProtocol, timeout)
}

func (m *Manager) FileContext(id string) (domain.ClearContext, error) {
	ctx, err := m.ClearContext(id)
	if err != nil {
		return ctx, err
	}
	return ctx, nil
}

func (m *Manager) AuthorizeFile(ctx domain.ClearContext, action func() error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.contacts[ctx.Remote]
	if m.closed || !ok || !approved(c) || ctx.Owner != m.Identity.ID || c.Conversation != ctx.Peer || c.PairingID != ctx.Pairing {
		return fmt.Errorf("file transfer pairing changed")
	}
	return action()
}
