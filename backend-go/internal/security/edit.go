package security

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"time"
)

const EditProtocol = "lymora-edit/1"

// Caller sequences group state before this lock. Never perform LAN I/O inside
// action: revocation and the single history commit serialize here.
func (m *Manager) AuthorizeEdits(contexts map[string]domain.ClearContext, action func() error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.closed {
		return fmt.Errorf("edit authorization stopped")
	}
	for id, ctx := range contexts {
		c, ok := m.contacts[id]
		if !ok || !approved(c) || ctx.Owner != m.Identity.ID || ctx.Remote != id || ctx.Pairing != c.PairingID || ctx.Peer != c.Conversation {
			return fmt.Errorf("edit pairing changed; review recipients")
		}
	}
	return action()
}
func (m *Manager) serveEdit(conn net.Conn, id string) {
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	var req domain.EditRequest
	if readEdit(conn, &req) != nil || req.Validate() != nil {
		return
	}
	ctx, err := m.ClearContext(id)
	if err != nil || req.Sender != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return
	}
	reply := domain.EditReply{Request: req, Result: "rejected"}
	// Handler takes service sequencing -> authorization -> history locks.
	if m.EditHandler != nil {
		if result, e := m.EditHandler(ctx, req); e == nil {
			reply = result
		}
	}
	_ = writeEdit(conn, reply)
}
func (m *Manager) ExchangeEdit(req domain.EditRequest) (domain.EditReply, error) {
	var reply domain.EditReply
	ctx, err := m.ClearContext(req.Recipient)
	if err != nil || req.Validate() != nil || ctx.Owner != req.Sender || ctx.Pairing != req.Pairing {
		return reply, fmt.Errorf("edit approval changed")
	}
	c, ok := m.contact(req.Recipient)
	if !ok {
		return reply, fmt.Errorf("paired route unavailable")
	}
	conn, err := m.dialApproved(req.Recipient, c.Address, EditProtocol, 3*time.Second)
	if err != nil {
		return reply, fmt.Errorf("edit not confirmed; no compatibility fallback: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	if err = writeEdit(conn, req); err != nil {
		return reply, err
	}
	if err = readEdit(conn, &reply); err != nil {
		return reply, err
	}
	if reply.Request != req {
		return reply, fmt.Errorf("edit reply does not match this revision")
	}
	switch reply.Result {
	case "applied", "already-applied", "superseded", "unavailable", "scope-changed", "conflict", "unsupported", "rejected":
	default:
		return reply, fmt.Errorf("unknown edit outcome")
	}
	current, e := m.ClearContext(req.Recipient)
	if e != nil || current != ctx {
		return reply, fmt.Errorf("edit approval changed before confirmation")
	}
	return reply, nil
}
