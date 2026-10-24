package domain

import (
	"testing"
)

func TestTransitions(t *testing.T) {
	for _, row := range []struct {
		from, to string
		ok       bool
	}{{Sending, Delivered, true}, {Delivered, Failed, false}, {Read, Sending, false}, {Failed, Sending, true}, {Sent, Failed, true}, {Delivered, Read, true}} {
		if CanTransition(row.from, row.to) != row.ok {
			t.Fatalf("%s -> %s", row.from, row.to)
		}
	}
}
