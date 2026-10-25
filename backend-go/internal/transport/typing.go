package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"time"
)

func (t *Service) SendTypingDirect(addr string, data []byte, m *domain.MessagePayload) (*domain.MessagePayload, error) {
	if t.PeerDispatcher.IsBusy(m.TargetPeerID) {
		return m, nil
	}
	if pc, ok := t.Pool.Lookup(addr); ok {
		if !pc.Mu.TryLock() {
			return m, nil
		}
		pc.Mu.Unlock()
	}
	if _, loaded := t.TypingBusy.LoadOrStore(addr, true); loaded {
		return m, nil
	}
	go func() {
		defer t.TypingBusy.Delete(addr)
		trace := t.Diagnostics.TraceFor(m)
		c, err := net.DialTimeout("tcp", addr, config.TypingFallbackDial)
		trace.Failure(err)
		if err != nil {
			return
		}
		defer c.Close()
		c.SetWriteDeadline(time.Now().Add(config.TypingWriteDeadline))
		_, err = c.Write(data)
		trace.Failure(err)
		trace.Mark("written", "one-shot TCP typing; no ACK or pooled message lock")
	}()
	return m, nil
}
