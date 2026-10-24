package messaging

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"sync"
	"time"
)

type TypingCoalescer struct {
	Tm        TypingSender                `json:"-"`
	Mu        sync.Mutex                  `json:"-"`
	PeerState map[string]*peerTypingState `json:"-"`
}

type peerTypingState struct {
	Mu           sync.Mutex  `json:"-"`
	TargetPeerID string      `json:"-"`
	IsTyping     bool        `json:"-"`
	LastSentMs   int64       `json:"-"`
	Timer        *time.Timer `json:"-"`
}

func NewTypingCoalescer(tm TypingSender) *TypingCoalescer {
	return &TypingCoalescer{
		Tm:        tm,
		PeerState: make(map[string]*peerTypingState),
	}
}

// 11. Send "typing" on FIRST keystroke immediately, then refresh every ~3s while typing continues
func (tc *TypingCoalescer) QueueTyping(targetPeerID string, isTyping bool, diagnosticID string) {
	tc.Mu.Lock()
	state, exists := tc.PeerState[targetPeerID]
	if !exists {
		state = &peerTypingState{
			TargetPeerID: targetPeerID,
		}
		tc.PeerState[targetPeerID] = state
	}
	tc.Mu.Unlock()

	state.Mu.Lock()
	defer state.Mu.Unlock()

	now := time.Now().UnixMilli()
	state.IsTyping = isTyping

	if !isTyping {
		// Stopped typing: send immediately
		if state.Timer != nil {
			state.Timer.Stop()
			state.Timer = nil
		}
		state.LastSentMs = now
		go func(pID string) {
			_, _ = tc.Tm.SendMessageObserved("", pID, "false", "TYPING", diagnosticID)
		}(targetPeerID)
		return
	}

	// First keystroke: send immediately! Refresh every 3 seconds while typing continues.
	if now-state.LastSentMs >= config.TypingPeriod.Milliseconds() || state.LastSentMs == 0 {
		state.LastSentMs = now
		go func(pID string) {
			_, _ = tc.Tm.SendMessageObserved("", pID, "true", "TYPING", diagnosticID)
		}(targetPeerID)
	}
}

type TypingSender interface {
	SendMessageObserved(string, string, string, string, string, ...time.Time) (*domain.MessagePayload, error)
}
