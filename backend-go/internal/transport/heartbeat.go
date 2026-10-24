package transport

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

// 3b: Application-level heartbeat on idle connections (tiny PING every ~10s, expect PONG, close after 2 missed)
func (p *Pool) HeartbeatLoop() {
	ticker := time.NewTicker(config.HeartbeatPeriod)
	defer ticker.Stop()

	for {
		select {
		case <-p.StopCh:
			return
		case <-ticker.C:
			p.CheckHeartbeats()
		}
	}
}

// KNOWN-DEFECT: second heartbeat failure removes while holding the same connection mutex (fix in Step 3).
func (p *Pool) CheckHeartbeats() {
	p.Mu.RLock()
	uniqueConns := make(map[*PooledConn]struct{})
	for _, pc := range p.Conns {
		if pc != nil && pc.IsAlive {
			uniqueConns[pc] = struct{}{}
		}
	}
	p.Mu.RUnlock()

	now := time.Now()
	for pc := range uniqueConns {
		if now.Sub(pc.LastUsedAt) < config.HeartbeatIdle {
			continue // Active recently, skip ping
		}

		go func(conn *PooledConn) {
			conn.Mu.Lock()
			defer conn.Mu.Unlock()
			if !conn.IsAlive || conn.Conn == nil {
				return
			}

			self := p.Tm.Store.GetSelfPeer()
			pingPayload, _ := json.Marshal(domain.MessagePayload{
				Type:         "PING",
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
			})

			_ = conn.Conn.SetWriteDeadline(time.Now().Add(config.HeartbeatDeadline))
			_ = conn.Conn.SetReadDeadline(time.Now().Add(config.HeartbeatDeadline))

			tPing := time.Now()
			_, err := conn.Conn.Write(append(pingPayload, '\n'))
			if err != nil {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					p.Remove(conn.TargetAddr)
				}
				return
			}

			line, err := conn.Reader.ReadBytes('\n')
			if err != nil || len(line) == 0 {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					p.Remove(conn.TargetAddr)
				}
				return
			}

			conn.MissedPings = 0
			conn.LastHeartbeatAt = time.Now()
			conn.LastRTTMs = time.Since(tPing).Milliseconds()
		}(pc)
	}
}
