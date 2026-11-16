package storage

import (
	"fmt"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) ReceiveClear(ctx domain.ClearContext, r domain.ClearRequest) (domain.ClearReply, error) {
	reply := domain.ClearReply{ClearRequest: r}
	if err := r.Validate(); err != nil {
		return reply, err
	}
	if r.Sender != ctx.Remote || r.Recipient != ctx.Owner || r.Pairing != ctx.Pairing {
		return reply, fmt.Errorf("clear context does not match the approved connection")
	}
	keys := s.clearKeys(ctx.Peer)
	applied := false
	err := s.clearTransaction(func(d *historySnapshot) (bool, error) {
		if d.Clear.Owner != ctx.Owner {
			return false, fmt.Errorf("clear history owner mismatch")
		}
		key := "in:" + ctx.Remote
		op, exists := d.Clear.Operations[key]
		if exists && op.Request.Pairing != ctx.Pairing {
			exists = false
		}
		if r.Action == "prepare" {
			if exists {
				n, _ := domain.ClearSequence(r.Sequence)
				old, _ := domain.ClearSequence(op.Request.Sequence)
				if n < old || n == old && op.Request.ID != r.ID {
					return false, fmt.Errorf("stale or conflicting clear operation")
				}
				if n == old {
					if op.Peer != ctx.Peer {
						return false, fmt.Errorf("clear conversation changed")
					}
					if op.State != "applied" && time.Now().UnixMilli() >= op.ExpiresAt {
						return false, fmt.Errorf("clear scope expired; review a new operation")
					}
					reply.Token, reply.Digest, reply.Count, reply.Result = op.Token, op.Digest, len(op.Instances), "prepared"
					return false, nil
				}
			}
			if _, ok := d.Clear.Operations[key]; !ok && len(d.Clear.Operations) >= domain.MaxClearRecords {
				return false, fmt.Errorf("clear record limit reached")
			}
			var err error
			op, err = preparedOperation(d, r, ctx.Peer, "everyone", keys)
			if err != nil {
				return false, err
			}
			d.Clear.Operations[key] = op
			reply.Token, reply.Digest, reply.Count, reply.Result = op.Token, op.Digest, len(op.Instances), "prepared"
			return true, nil
		}
		if !exists || op.Peer != ctx.Peer || r.ID != op.Request.ID || r.Sequence != op.Request.Sequence || r.Token != op.Token || r.Digest != op.Digest {
			return false, fmt.Errorf("unknown, stale or conflicting prepared clear scope")
		}
		reply.Count = len(op.Instances)
		if op.State == "applied" {
			reply.Result = "already-applied"
			return false, nil
		}
		if op.State != "prepared" || time.Now().UnixMilli() >= op.ExpiresAt {
			return false, fmt.Errorf("clear scope expired; fresh confirmation required")
		}
		removeClearScope(d, op)
		op.State, op.LocalCleared = "applied", true
		d.Clear.Operations[key] = op
		reply.Result = "applied"
		applied = true
		return true, nil
	})
	if err == nil && applied {
		s.publishScopedClear(ctx.Peer)
	}
	return reply, err
}
