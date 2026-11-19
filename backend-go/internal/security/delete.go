package security

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"time"
)

const DeleteProtocol = "lymora-delete/1"

func (m *Manager) serveDelete(conn net.Conn, id string) {
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	var req domain.DeleteRequest
	if readAction(conn, &req, domain.DeleteFrameLimit) != nil || req.Validate() != nil {
		return
	}
	ctx, err := m.ClearContext(id)
	if err != nil || req.Sender != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return
	}
	reply := domain.DeleteReply{Request: req, Result: "rejected"}
	if m.DeleteHandler != nil {
		if result, e := m.DeleteHandler(ctx, req); e == nil {
			reply = result
		}
	}
	_ = writeAction(conn, reply, domain.DeleteFrameLimit)
}
func (m *Manager) ExchangeDelete(req domain.DeleteRequest) (domain.DeleteReply, error) {
	var reply domain.DeleteReply
	ctx, err := m.ClearContext(req.Recipient)
	if err != nil || req.Validate() != nil || ctx.Owner != req.Sender || ctx.Pairing != req.Pairing {
		return reply, fmt.Errorf("deletion approval changed")
	}
	c, ok := m.contact(req.Recipient)
	if !ok {
		return reply, fmt.Errorf("paired route unavailable")
	}
	conn, err := m.dialApproved(req.Recipient, c.Address, DeleteProtocol, 3*time.Second)
	if err != nil {
		return reply, fmt.Errorf("deletion not confirmed; no compatibility fallback: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	if err = writeAction(conn, req, domain.DeleteFrameLimit); err != nil {
		return reply, err
	}
	if err = readAction(conn, &reply, domain.DeleteFrameLimit); err != nil {
		return reply, err
	}
	if reply.Request != req {
		return reply, fmt.Errorf("deletion reply does not match this attempt")
	}
	switch reply.Result {
	case "applied", "already-applied", "unavailable", "scope-changed", "unsupported", "rejected":
	default:
		return reply, fmt.Errorf("invalid deletion outcome")
	}
	current, e := m.ClearContext(req.Recipient)
	if e != nil || current != ctx {
		return reply, fmt.Errorf("deletion approval changed before confirmation")
	}
	return reply, nil
}
