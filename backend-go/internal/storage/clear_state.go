package storage

import (
	"fmt"
	"strconv"
	"strings"

	"github.com/yourname/messenger-backend/internal/domain"
)

func newClearState() (*domain.ClearState, error) {
	epoch, err := domain.ClearID()
	return &domain.ClearState{Cleared: map[string]uint64{}, Version: 1, Epoch: epoch, Instances: map[string]map[string]string{}, Operations: map[string]domain.ClearOperation{}}, err
}

func ensureSnapshotInstances(d *historySnapshot) error {
	for key, list := range d.Messages {
		if d.Clear.Instances[key] == nil {
			d.Clear.Instances[key] = map[string]string{}
		}
		for _, m := range list {
			if m == nil || !domain.IsConversationMessage(m) {
				continue
			}
			if d.Clear.Instances[key][m.ID] != "" {
				continue
			}
			if d.Clear.Next == ^uint64(0) {
				return fmt.Errorf("history instance counter exhausted")
			}
			d.Clear.Next++
			d.Clear.Instances[key][m.ID] = d.Clear.Epoch + "-" + strconv.FormatUint(d.Clear.Next, 10)
		}
	}
	return nil
}

func (s *Store) ensureInstancesLocked() error {
	return ensureSnapshotInstances(&historySnapshot{Clear: s.Clear, Messages: s.Messages})
}

func (s *Store) allocateInstanceLocked(peer, id string) bool {
	if s.Clear == nil || s.Clear.Next == ^uint64(0) {
		return false
	}
	if s.Clear.Instances[peer] == nil {
		s.Clear.Instances[peer] = map[string]string{}
	}
	s.Clear.Next++
	s.Clear.Instances[peer][id] = s.Clear.Epoch + "-" + strconv.FormatUint(s.Clear.Next, 10)
	return true
}

func validInstance(c *domain.ClearState, value string) bool {
	if !strings.HasPrefix(value, c.Epoch+"-") {
		return false
	}
	n, err := domain.ClearSequence(strings.TrimPrefix(value, c.Epoch+"-"))
	return err == nil && n <= c.Next
}

func validateClearState(d *historySnapshot) error {
	c := d.Clear
	if c == nil || c.Version != 1 || !domain.ClearHex(c.Epoch, 16) || c.Cleared == nil || c.Instances == nil || c.Operations == nil || len(c.Operations) > domain.MaxClearRecords || c.Owner != "" && !domain.ClearDevice(c.Owner) {
		return fmt.Errorf("invalid or missing durable clear state")
	}
	for key, n := range c.Cleared {
		if key == "" || len(key) > 256 || n > c.Next {
			return fmt.Errorf("invalid cleared message boundary")
		}
	}
	seen := map[string]bool{}
	for key, rows := range c.Instances {
		if key == "" || len(key) > 256 || rows == nil {
			return fmt.Errorf("invalid message instance scope")
		}
		for id, row := range rows {
			if id == "" || !validInstance(c, row) || seen[row] {
				return fmt.Errorf("invalid or reused local message instance")
			}
			seen[row] = true
		}
	}
	for key, list := range d.Messages {
		for _, m := range list {
			if domain.IsConversationMessage(m) && c.Instances[key][m.ID] == "" {
				return fmt.Errorf("missing local message instance")
			}
		}
	}
	for key, op := range c.Operations {
		if err := validateClearOperation(c, key, op); err != nil {
			return err
		}
	}
	return nil
}

func validateClearOperation(c *domain.ClearState, key string, op domain.ClearOperation) error {
	r := op.Request
	_, seqErr := domain.ClearSequence(r.Sequence)
	if !domain.ClearDevice(c.Owner) || seqErr != nil || r.Version != 1 || r.Kind != "clear-conversation" || r.Action != "prepare" || !domain.ClearHex(r.ID, 16) || r.Token != "" || r.Digest != "" || op.Peer == "" || len(op.Peer) > 256 || len(op.Keys) == 0 || len(op.Keys) > 256 || !domain.ClearHex(op.Token, 16) || !domain.ClearHex(op.Digest, 32) || op.ExpiresAt <= 0 || op.RemoteCount < 0 {
		return fmt.Errorf("invalid durable clear operation")
	}
	if op.Scope == "me" {
		if key != "local:"+op.Peer || r.Sender != c.Owner || r.Recipient != c.Owner || r.Pairing != "" || op.RemoteToken != "" || op.RemoteDigest != "" {
			return fmt.Errorf("invalid local clear owner")
		}
	} else if op.Scope == "everyone" {
		if r.Validate() != nil || !(key == "in:"+r.Sender && r.Recipient == c.Owner || key == "out:"+r.Recipient && r.Sender == c.Owner) {
			return fmt.Errorf("invalid paired clear owner")
		}
	} else {
		return fmt.Errorf("invalid clear scope")
	}
	switch op.State {
	case "preparing", "prepared", "pending", "confirmed", "not-confirmed", "applied":
	default:
		return fmt.Errorf("invalid clear outcome")
	}
	if op.Scope == "me" && op.State != "prepared" && op.State != "confirmed" {
		return fmt.Errorf("invalid local clear state")
	}
	if strings.HasPrefix(key, "in:") && op.State != "prepared" && op.State != "applied" {
		return fmt.Errorf("invalid incoming clear state")
	}
	if op.State == "pending" && op.PendingUntil <= 0 {
		return fmt.Errorf("missing clear delivery deadline")
	}
	if op.LocalCleared && op.State == "prepared" || !op.LocalCleared && (op.State == "confirmed" || op.State == "applied" || op.State == "pending") {
		return fmt.Errorf("inconsistent clear outcome")
	}
	if (op.RemoteToken != "" || op.RemoteDigest != "") && (!domain.ClearHex(op.RemoteToken, 16) || !domain.ClearHex(op.RemoteDigest, 32) || op.Scope != "everyone" || !strings.HasPrefix(key, "out:")) {
		return fmt.Errorf("invalid remote clear scope")
	}
	if op.Scope == "everyone" && strings.HasPrefix(key, "out:") && (op.State == "prepared" || op.State == "pending" || op.State == "confirmed") && op.RemoteToken == "" {
		return fmt.Errorf("missing prepared peer scope")
	}
	seen := map[string]bool{}
	for _, v := range op.Instances {
		if !validInstance(c, v) || seen[v] {
			return fmt.Errorf("invalid clear manifest")
		}
		seen[v] = true
	}
	for i, v := range op.Instances {
		if i > 0 && op.Instances[i-1] >= v {
			return fmt.Errorf("noncanonical clear manifest")
		}
	}
	keys := map[string]bool{}
	for _, v := range op.Keys {
		if v == "" || len(v) > 256 || keys[v] {
			return fmt.Errorf("invalid clear conversation link")
		}
		keys[v] = true
	}
	if !keys[op.Peer] || domain.ClearScopeDigest(r, op.Token, op.Instances) != op.Digest {
		return fmt.Errorf("clear scope digest mismatch")
	}
	return nil
}
