package storage

import (
	"fmt"
	"sort"
	"strconv"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

func clearKey(ctx domain.ClearContext, scope string) string {
	if scope == "me" {
		return "local:" + ctx.Peer
	}
	return "out:" + ctx.Remote
}

func (s *Store) ClearCurrent(ctx domain.ClearContext, scope string) (domain.ClearView, error) {
	if scope != "me" && scope != "everyone" {
		return domain.ClearView{}, fmt.Errorf("invalid clear scope")
	}
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	if s.Clear == nil || s.Clear.Owner != ctx.Owner {
		return domain.ClearView{}, fmt.Errorf("history owner unavailable")
	}
	op, ok := s.Clear.Operations[clearKey(ctx, scope)]
	if !ok || op.Request.Pairing != ctx.Pairing || op.Peer != ctx.Peer {
		return domain.ClearView{Scope: scope, Revision: "0", State: "idle"}, nil
	}
	view := domain.ClearOperationView(op)
	if view.State == "pending" && time.Now().UnixMilli() >= op.PendingUntil {
		view.State = "not-confirmed"
		view.PeerConfirmed = false
	}
	return view, nil
}

func (s *Store) clearKeys(peer string) []string {
	keys := []string{peer}
	seen := map[string]bool{peer: true}
	if p, ok := s.PeerRegistry.Lookup(peer); ok {
		for _, alias := range p.Aliases {
			if other, found := s.PeerRegistry.Lookup(alias); found && other.ID != p.ID {
				continue
			}
			if alias != "" && !seen[alias] {
				keys = append(keys, alias)
				seen[alias] = true
			}
		}
	}
	return keys
}

func preparedOperation(d *historySnapshot, r domain.ClearRequest, peer, scope string, keys []string) (domain.ClearOperation, error) {
	token, err := domain.ClearID()
	if err != nil {
		return domain.ClearOperation{}, err
	}
	var instances []string
	for _, key := range keys {
		for _, m := range d.Messages[key] {
			if domain.IsConversationMessage(m) {
				instances = append(instances, d.Clear.Instances[key][m.ID])
			}
		}
	}
	sort.Strings(instances)
	op := domain.ClearOperation{Request: r, Peer: peer, Scope: scope, Keys: keys, Instances: instances, Token: token, ExpiresAt: time.Now().Add(3 * time.Minute).UnixMilli(), State: "prepared"}
	op.Digest = domain.ClearScopeDigest(r, token, instances)
	return op, nil
}

func (s *Store) PrepareClear(ctx domain.ClearContext, scope, id, expected string) (domain.ClearOperation, error) {
	var result domain.ClearOperation
	if !domain.ClearHex(id, 16) || ctx.Peer == "" || len(ctx.Peer) > 256 || scope != "me" && scope != "everyone" {
		return result, fmt.Errorf("invalid clear review request")
	}
	keys := s.clearKeys(ctx.Peer)
	err := s.clearTransaction(func(d *historySnapshot) (bool, error) {
		if d.Clear.Owner != ctx.Owner {
			return false, fmt.Errorf("history owner changed")
		}
		key := clearKey(ctx, scope)
		old, exists := d.Clear.Operations[key]
		current := uint64(0)
		if exists && old.Request.Pairing == ctx.Pairing && old.Peer == ctx.Peer {
			if old.Request.ID == id {
				result = old
				return false, nil
			}
			if old.State == "pending" && time.Now().UnixMilli() < old.PendingUntil {
				return false, fmt.Errorf("another clear is pending; review its outcome first")
			}
			current, _ = domain.ClearSequence(old.Request.Sequence)
		}
		if expected != strconv.FormatUint(current, 10) || current == ^uint64(0) {
			return false, fmt.Errorf("clear review changed; reopen the dialog")
		}
		if !exists && len(d.Clear.Operations) >= domain.MaxClearRecords {
			return false, fmt.Errorf("durable clear record limit reached")
		}
		r := domain.ClearRequest{Kind: "clear-conversation", Version: 1, Action: "prepare", ID: id, Sender: ctx.Owner, Recipient: ctx.Remote, Pairing: ctx.Pairing, Sequence: strconv.FormatUint(current+1, 10)}
		if scope == "me" {
			r.Recipient = ctx.Owner
		} else if err := r.Validate(); err != nil {
			return false, err
		}
		var err error
		result, err = preparedOperation(d, r, ctx.Peer, scope, keys)
		if err != nil {
			return false, err
		}
		if scope == "everyone" {
			result.State = "preparing"
		}
		d.Clear.Operations[key] = result
		return true, nil
	})
	return result, err
}

func (s *Store) ClearOperation(ctx domain.ClearContext, scope, id string) (domain.ClearOperation, error) {
	s.Mu.RLock()
	defer s.Mu.RUnlock()
	op, ok := s.Clear.Operations[clearKey(ctx, scope)]
	if !ok || op.Peer != ctx.Peer || op.Request.ID != id || op.Request.Pairing != ctx.Pairing || s.Clear.Owner != ctx.Owner {
		return op, fmt.Errorf("clear operation changed; review again")
	}
	// Return an owned manifest; callers cannot expand the prepared scope.
	op.Keys = append([]string(nil), op.Keys...)
	op.Instances = append([]string(nil), op.Instances...)
	return op, nil
}
