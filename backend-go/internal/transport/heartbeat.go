package transport

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	"github.com/yourname/messenger-backend/internal/protocol"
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

// Evict after releasing the transaction lock: Remove may close this socket.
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
			remove := false
			defer func() {
				conn.Mu.Unlock()
				if remove {
					p.RemoveConnection(conn)
				}
			}()
			if !conn.IsAlive || conn.Conn == nil {
				return
			}

			self := p.Tm.Store.GetSelfPeer()
			ping := domain.MessagePayload{
				Type:         "PING",
				TCPPort:      self.TCPPort,
				From:         self.DisplayName,
				DisplayName:  self.DisplayName,
				SenderPeerID: fmt.Sprintf("%s:%d", self.IPAddress, self.TCPPort),
			}
			if p.Tm.Security != nil {
				if err := p.Tm.Security.Bind(&ping, conn.PeerID); err != nil {
					remove = true
					return
				}
			}
			pingPayload, _ := protocol.EncodeFrame(ping)

			_ = conn.Conn.SetWriteDeadline(time.Now().Add(config.HeartbeatDeadline))
			_ = conn.Conn.SetReadDeadline(time.Now().Add(config.HeartbeatDeadline))

			tPing := time.Now()
			_, err := conn.Conn.Write(pingPayload)
			if err != nil {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					remove = true
				}
				return
			}

			line, err := protocol.ReadFrame(conn.Reader)
			if err != nil || len(line) == 0 {
				conn.MissedPings++
				if conn.MissedPings >= 2 {
					conn.IsAlive = false
					_ = conn.Conn.Close()
					remove = true
				}
				return
			}

			conn.MissedPings = 0
			if p.Tm.Security != nil {
				var pong domain.MessagePayload
				if json.Unmarshal(line, &pong) != nil || pong.Type != "PONG" || p.Tm.Security.CheckIncoming(conn.Conn, &pong) != nil {
					remove = true
					return
				}
			}
			conn.LastHeartbeatAt = time.Now()
			conn.LastRTTMs = time.Since(tPing).Milliseconds()
		}(pc)
	}
}
