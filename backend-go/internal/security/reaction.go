package security

import (
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"time"
)

const ReactionProtocol = "lymora-reaction/1"

func (m *Manager) serveReaction(conn net.Conn, id string) {
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	var req domain.ReactionRequest
	if readAction(conn, &req, domain.ReactionFrameLimit) != nil || req.Validate() != nil {
		return
	}
	ctx, err := m.ClearContext(id)
	if err != nil || req.Actor != ctx.Remote || req.Recipient != ctx.Owner || req.Pairing != ctx.Pairing {
		return
	}
	reply := domain.ReactionReply{Request: req, Result: "rejected"}
	if m.ReactionHandler != nil {
		if result, e := m.ReactionHandler(ctx, req); e == nil {
			reply = result
		}
	}
	_ = writeAction(conn, reply, domain.ReactionFrameLimit)
}

func (m *Manager) ExchangeReaction(req domain.ReactionRequest) (domain.ReactionReply, error) {
	var reply domain.ReactionReply
	ctx, err := m.ClearContext(req.Recipient)
	if err != nil || req.Validate() != nil || ctx.Owner != req.Actor || ctx.Pairing != req.Pairing {
		return reply, fmt.Errorf("reaction approval changed")
	}
	c, ok := m.contact(req.Recipient)
	if !ok {
		return reply, fmt.Errorf("paired route unavailable")
	}
	conn, err := m.dialApproved(req.Recipient, c.Address, ReactionProtocol, 3*time.Second)
	if err != nil {
		return reply, fmt.Errorf("reaction not confirmed; no compatibility fallback: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(8 * time.Second))
	if err = writeAction(conn, req, domain.ReactionFrameLimit); err != nil {
		return reply, err
	}
	if err = readAction(conn, &reply, domain.ReactionFrameLimit); err != nil {
		return reply, err
	}
	if reply.Request != req {
		return reply, fmt.Errorf("reaction response does not match this operation")
	}
	switch reply.Result {
	case "applied", "already-applied", "superseded", "conflict", "unavailable", "scope-changed", "rejected":
	default:
		return reply, fmt.Errorf("unknown reaction outcome")
	}
	current, err := m.ClearContext(req.Recipient)
	if err != nil || current != ctx {
		return reply, fmt.Errorf("reaction approval changed before confirmation")
	}
	return reply, nil
}
