package storage

import (
	"fmt"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) UpdateClear(ctx domain.ClearContext, scope, id string, update func(*domain.ClearOperation) error) (domain.ClearView, error) {
	var view domain.ClearView
	err := s.clearTransaction(func(d *historySnapshot) (bool, error) {
		key := clearKey(ctx, scope)
		op, ok := d.Clear.Operations[key]
		if !ok || d.Clear.Owner != ctx.Owner || op.Request.ID != id || op.Peer != ctx.Peer || op.Request.Pairing != ctx.Pairing {
			return false, fmt.Errorf("clear operation changed; review again")
		}
		if err := update(&op); err != nil {
			return false, err
		}
		d.Clear.Operations[key] = op
		view = domain.ClearOperationView(op)
		return true, nil
	})
	return view, err
}

func (s *Store) CommitLocalClear(ctx domain.ClearContext, scope, id string) (domain.ClearView, error) {
	changed := false
	var view domain.ClearView
	err := s.clearTransaction(func(d *historySnapshot) (bool, error) {
		key := clearKey(ctx, scope)
		op, ok := d.Clear.Operations[key]
		if !ok || d.Clear.Owner != ctx.Owner || op.Request.ID != id || op.Peer != ctx.Peer || op.Request.Pairing != ctx.Pairing {
			return false, fmt.Errorf("clear operation changed; review again")
		}
		if op.LocalCleared {
			if scope == "everyone" && (op.State == "not-confirmed" || op.State == "pending" && time.Now().UnixMilli() >= op.PendingUntil) {
				op.State = "pending"
				op.PendingUntil = time.Now().Add(30 * time.Second).UnixMilli()
				d.Clear.Operations[key] = op
				view = domain.ClearOperationView(op)
				return true, nil
			}
			view = domain.ClearOperationView(op)
			return false, nil
		}
		if op.State != "prepared" || time.Now().UnixMilli() >= op.ExpiresAt {
			return false, fmt.Errorf("clear scope is not ready or expired; review again")
		}
		removeClearScope(d, op)
		op.LocalCleared = true
		op.State = "pending"
		op.PendingUntil = time.Now().Add(30 * time.Second).UnixMilli()
		if scope == "me" {
			op.State = "confirmed"
		}
		d.Clear.Operations[key] = op
		view = domain.ClearOperationView(op)
		changed = true
		return true, nil
	})
	if err == nil && changed {
		s.publishScopedClear(ctx.Peer)
	}
	return view, err
}
