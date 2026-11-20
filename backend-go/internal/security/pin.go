package security

import (
	"fmt"
	"net"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

const PinProtocol = "lymora-pin/1"

func (m *Manager) servePin(conn net.Conn, id string) {
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	var req domain.PinRequest
	if readAction(conn, &req, domain.PinFrameLimit) != nil || req.Validate() != nil {
		return
	}
	ctx, err := m.ClearContext(id)
	if err != nil || req.Actor != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return
	}
	reply := domain.PinReply{Request: req, Result: "rejected"}
	if m.PinHandler != nil {
		if result, e := m.PinHandler(ctx, req); e == nil {
			reply = result
		}
	}
	_ = writeAction(conn, reply, domain.PinFrameLimit)
}

func (m *Manager) ExchangePin(req domain.PinRequest) (domain.PinReply, error) {
	var reply domain.PinReply
	ctx, err := m.ClearContext(req.Recipient)
	if err != nil || req.Validate() != nil || ctx.Owner != req.Actor || ctx.Pairing != req.Pairing {
		return reply, fmt.Errorf("pin approval changed")
	}
	contact, ok := m.contact(req.Recipient)
	if !ok {
		return reply, fmt.Errorf("paired route unavailable")
	}
	conn, err := m.dialApproved(req.Recipient, contact.Address, PinProtocol, 3*time.Second)
	if err != nil {
		return reply, fmt.Errorf("pin not confirmed; no compatibility fallback: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	if err = writeAction(conn, req, domain.PinFrameLimit); err != nil {
		return reply, err
	}
	if err = readAction(conn, &reply, domain.PinFrameLimit); err != nil {
		return reply, err
	}
	if reply.Request != req {
		return reply, fmt.Errorf("pin response does not match this operation")
	}
	switch reply.Result {
	case "applied", "already-applied", "superseded", "conflict", "unavailable", "scope-changed", "rejected":
	default:
		return reply, fmt.Errorf("unknown pin outcome")
	}
	current, err := m.ClearContext(req.Recipient)
	if err != nil || current != ctx {
		return reply, fmt.Errorf("pin approval changed before confirmation")
	}
	return reply, nil
}
