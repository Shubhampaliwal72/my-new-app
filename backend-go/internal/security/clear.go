package security

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (m *Manager) LocalClearContext(peer string) domain.ClearContext {
	return domain.ClearContext{Owner: m.Identity.ID, Peer: peer}
}

func (m *Manager) ClearContext(target string) (domain.ClearContext, error) {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.contactLocked(target)
	if !ok || !approved(c) || m.closed {
		return domain.ClearContext{}, fmt.Errorf("pair and verify this device before clearing both copies")
	}
	return domain.ClearContext{Owner: m.Identity.ID, Remote: c.DeviceID, Peer: c.Conversation, Pairing: c.PairingID}, nil
}

// A short storage transaction runs inside current authorization. Revocation
// serializes before or after it, never changes the target during the commit.
func (m *Manager) AuthorizeClear(ctx domain.ClearContext, action func() error) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	c, ok := m.contacts[ctx.Remote]
	if m.closed || !ok || !approved(c) || ctx.Owner != m.Identity.ID || c.Conversation != ctx.Peer || c.PairingID != ctx.Pairing {
		return fmt.Errorf("clear approval or conversation changed")
	}
	return action()
}

func (m *Manager) contactLocked(target string) (Contact, bool) {
	if c, ok := m.contacts[target]; ok {
		return c, true
	}
	for _, c := range m.contacts {
		if c.Conversation == target {
			return c, true
		}
	}
	return Contact{}, false
}

func strictControl(conn net.Conn, value interface{}) error {
	// Keep one bounded outer JSON value; reject unknown fields/trailing values.
	var raw json.RawMessage
	if err := readControl(conn, &raw); err != nil {
		return err
	}
	d := json.NewDecoder(bytes.NewReader(raw))
	d.DisallowUnknownFields()
	if err := d.Decode(value); err != nil {
		return err
	}
	if d.Decode(new(interface{})) != io.EOF {
		return fmt.Errorf("trailing control data")
	}
	return nil
}

func (m *Manager) serveClear(conn net.Conn, id string) {
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
	var request domain.ClearRequest
	if strictControl(conn, &request) != nil || request.Validate() != nil {
		return
	}
	ctx, err := m.ClearContext(id)
	if err != nil {
		return
	}
	if request.Sender != ctx.Remote || request.Recipient != ctx.Owner || request.Pairing != ctx.Pairing {
		return
	}
	var reply domain.ClearReply
	err = m.AuthorizeClear(ctx, func() error {
		if m.ClearHandler == nil {
			return fmt.Errorf("clear control unavailable")
		}
		var e error
		reply, e = m.ClearHandler(ctx, request)
		return e
	})
	if err != nil {
		reply = domain.ClearReply{ClearRequest: request, Result: "rejected", Error: "Clear was not confirmed. Review the scope, pairing, and storage before retrying."}
	}
	_ = writeControl(conn, reply)
}

func (m *Manager) ExchangeClear(ctx domain.ClearContext, request domain.ClearRequest) (domain.ClearReply, error) {
	var reply domain.ClearReply
	current, err := m.ClearContext(ctx.Remote)
	if err != nil || current != ctx || request.Validate() != nil || request.Sender != ctx.Owner || request.Recipient != ctx.Remote || request.Pairing != ctx.Pairing {
		return reply, fmt.Errorf("clear approval changed")
	}
	c, ok := m.contact(ctx.Remote)
	if !ok {
		return reply, fmt.Errorf("paired route unavailable")
	}
	conn, err := m.dialApproved(ctx.Remote, c.Address, ControlProtocol, 3*time.Second)
	if err != nil {
		return reply, fmt.Errorf("clear control was not confirmed; check compatible builds and pairing on both PCs; no legacy fallback was attempted: %w", err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
	if err = writeControl(conn, request); err != nil {
		return reply, err
	}
	if err = strictControl(conn, &reply); err != nil {
		return reply, err
	}
	if reply.Kind != request.Kind || reply.Version != request.Version || reply.Action != request.Action || reply.ID != request.ID || reply.Sender != request.Sender || reply.Recipient != request.Recipient || reply.Pairing != request.Pairing || reply.Sequence != request.Sequence || reply.Count < 0 || reply.Error != "" {
		return reply, fmt.Errorf("peer did not confirm this clear operation")
	}
	if request.Action == "prepare" {
		if reply.Result != "prepared" || !domain.ClearHex(reply.Token, 16) || !domain.ClearHex(reply.Digest, 32) {
			return reply, fmt.Errorf("peer did not prepare a fixed scope")
		}
	} else if reply.Token != request.Token || reply.Digest != request.Digest || reply.Result != "applied" && reply.Result != "already-applied" {
		return reply, fmt.Errorf("peer did not acknowledge the committed scope")
	}
	if current, err = m.ClearContext(ctx.Remote); err != nil || current != ctx {
		return reply, fmt.Errorf("clear approval changed before acknowledgement")
	}
	return reply, nil
}
