package transport

import (
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"time"
)

// KNOWN-DEFECT: typing writes never drain the peer's TCP ACK (fix in Step 3).
func (t *Service) SendTypingDirect(targetAddr string, payloadBytes []byte, msg *domain.MessagePayload) (*domain.MessagePayload, error) {
	trace := t.Diagnostics.TraceFor(msg)
	trace.Attempt(targetAddr, false)
	trace.Mark("dial_or_reuse_started", "typing bypasses dispatcher, shares pooled lock")
	dialStarted := time.Now()
	pc, err := t.Pool.GetOrCreate("", targetAddr)
	trace.Failure(err)
	trace.Mark("dial_or_reuse_completed", "")
	if err == nil && pc != nil {
		trace.Connection(pc.Conn, pc.CreatedAt, pc.CreatedAt.Before(dialStarted))
		trace.Mark("connection_lock_wait", "typing shares heartbeat/message lock")
		pc.Mu.Lock()
		trace.Mark("connection_lock_acquired", "")
		if pc.IsAlive && pc.Conn != nil {
			_ = pc.Conn.SetWriteDeadline(time.Now().Add(config.TypingWriteDeadline))
			_, wErr := pc.Conn.Write(payloadBytes)
			pc.Mu.Unlock()
			trace.Failure(wErr)
			trace.Mark("write_completed", "typing; ACK is NOT read by current sender")
			if wErr == nil {
				trace.Mark("written", "typing; no ACK read")
			}
			if wErr == nil {
				return msg, nil
			}
		} else {
			pc.Mu.Unlock()
		}
	}

	trace.Attempt(targetAddr, true)
	trace.Mark("typing_fallback_scheduled", "800ms dial in goroutine")
	// Fallback lightweight one-shot for typing
	go func() {
		conn, dErr := net.DialTimeout("tcp", targetAddr, config.TypingFallbackDial)
		trace.Failure(dErr)
		trace.Mark("typing_fallback_dial_completed", "")
		if dErr == nil {
			defer conn.Close()
			_ = conn.SetWriteDeadline(time.Now().Add(config.TypingWriteDeadline))
			_, writeErr := conn.Write(payloadBytes)
			trace.Failure(writeErr)
			trace.SocketAddresses(conn)
			trace.Mark("write_completed", "typing fallback; no ACK read")
			if writeErr == nil {
				trace.Mark("written", "typing fallback")
			}
		}
	}()
	return msg, nil
}
