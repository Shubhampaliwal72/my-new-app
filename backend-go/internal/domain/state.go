package domain

import (
	"sync"
)

// State is the legacy in-memory record shared by repository views. Moving the
// same mutex and pointer maps preserves lock order and pointer aliasing. Step 3
// can replace this compatibility view with narrower immutable operations.
type State struct {
	Mu sync.RWMutex `json:"-"`
	PeerRegistry
	ProfileMu  sync.RWMutex                 `json:"-"`
	Messages   map[string][]*MessagePayload `json:"-"`
	Groups     map[string]GroupRecord       `json:"-"`
	Profile    Profile                      `json:"-"`
	InstanceID string                       `json:"-"`
	SeqMu      sync.Mutex                   `json:"-"`
	SeqNums    map[string]uint64            `json:"-"`
}

// Trace records a local phase without coupling repositories to diagnostic storage.
type Trace interface {
	Mark(stage, detail string)
	Failure(error)
}

type NoTrace struct{}

func (NoTrace) Mark(string, string) {}
func (NoTrace) Failure(error)       {}
