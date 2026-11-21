package storage

import (
	"fmt"

	"github.com/yourname/messenger-backend/internal/domain"
)

func (s *Store) ApplyTransferControl(id, actor string, c domain.TransferControl) (string, error) {
	result := "applied"
	err := s.historyTransaction(func(d *historySnapshot) (bool, error) {
		r, ok := d.Transfers.Records[id]
		if !ok {
			return false, fmt.Errorf("unknown transfer")
		}
		n, err := domain.ClearSequence(c.Counter)
		if err != nil || !domain.ClearHex(c.Operation, 16) || (c.Action != "pause" && c.Action != "resume" && c.Action != "cancel") {
			return false, fmt.Errorf("invalid control")
		}
		var slot *domain.TransferControl
		switch actor {
		case r.Descriptor.Sender:
			slot = &r.SenderControl
		case r.Descriptor.Recipient:
			slot = &r.RecipientControl
		default:
			return false, fmt.Errorf("control actor is not a participant")
		}
		previous, _ := domain.ClearSequence(slot.Counter)
		if n < previous {
			result = "superseded"
			return false, nil
		}
		if n == previous {
			if *slot != c {
				return false, fmt.Errorf("conflicting control revision")
			}
			result = "already-applied"
			return false, nil
		}
		if r.Terminal() {
			result = r.State
			return false, nil
		}
		if r.State == "publishing" {
			result = "already-publishing"
			return false, nil
		}
		if r.Mode == "from-beginning" && r.State == "active" {
			result = "whole-file-send-active"
			return false, nil
		}
		*slot = c
		if c.Action == "cancel" {
			r.State = "cancelled"
		} else if r.State != "publishing" {
			r.State = "interrupted"
		}
		d.Transfers.Records[id] = r
		return true, nil
	}, func(*historySnapshot) {})
	return result, err
}
