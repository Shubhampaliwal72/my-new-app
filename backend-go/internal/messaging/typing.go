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
	Mu           sync.Mutex `json:"-"`
	TargetPeerID string     `json:"-"`
	IsTyping     bool       `json:"-"`
	LastSentMs   int64      `json:"-"`
	Counter      uint64
	Timer        *time.Timer `json:"-"`
}

func NewTypingCoalescer(tm TypingSender) *TypingCoalescer {
	return &TypingCoalescer{
		Tm:        tm,
		PeerState: make(map[string]*peerTypingState),
	}
}

// 11. Send "typing" on FIRST keystroke immediately, then refresh every ~3s while typing continues
func (tc *TypingCoalescer) QueueTyping(targetPeerID string, isTyping bool, diagnosticID string, counters ...uint64) {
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

	counter := state.Counter + 1
	if len(counters) > 0 && counters[0] > 0 {
		counter = counters[0]
		if counter <= state.Counter {
			return
		}
	}
	state.Counter = counter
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
			_, _ = tc.Tm.SendTypingObserved(pID, false, counter, diagnosticID)
		}(targetPeerID)
		return
	}

	// First keystroke: send immediately! Refresh every 3 seconds while typing continues.
	if len(counters) > 0 || now-state.LastSentMs >= config.TypingPeriod.Milliseconds() || state.LastSentMs == 0 {
		state.LastSentMs = now
		go func(pID string) {
			_, _ = tc.Tm.SendTypingObserved(pID, true, counter, diagnosticID)
		}(targetPeerID)
	}
}

type TypingSender interface {
	SendTypingObserved(string, bool, uint64, string) (*domain.MessagePayload, error)
}

func (t *Service) SendTypingObserved(target string, typing bool, counter uint64, id string) (*domain.MessagePayload, error) {
	body := "false"
	if typing {
		body = "true"
	}
	trace := t.Diagnostics.Begin(id, "typing", "sender", "TCP", target)
	return t.sendDirect(id, target, body, "TYPING", time.Now(), trace, counter)
}
