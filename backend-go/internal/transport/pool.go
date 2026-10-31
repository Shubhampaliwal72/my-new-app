package transport

import (
	"bufio"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/domain"
	log "github.com/yourname/messenger-backend/internal/logging"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

type Pool struct {
	Tm               *Service               `json:"-"`
	Mu               sync.RWMutex           `json:"-"`
	Conns            map[string]*PooledConn `json:"-"`
	RetriesPerformed atomic.Int64           `json:"-"`
	StopCh           chan struct{}          `json:"-"`
}

func NewPeerConnectionPool(tm *Service) *Pool {
	p := &Pool{
		Tm:     tm,
		Conns:  make(map[string]*PooledConn),
		StopCh: make(chan struct{}),
	}
	go p.HeartbeatLoop()
	return p
}

func (p *Pool) DialTCP(targetAddr string, timeout time.Duration, targets ...string) (net.Conn, *bufio.Reader, error) {
	d := net.Dialer{
		Timeout:   timeout,
		KeepAlive: config.KeepAlivePeriod, // 3a: TCP Keepalive on all connections (10-15s)
	}
	var conn net.Conn
	var err error
	target := targetAddr
	if len(targets) > 0 {
		target = targets[0]
	}
	if p.Tm.Security != nil {
		conn, err = p.Tm.Security.Dial(target, targetAddr, timeout)
	} else {
		conn, err = d.Dial("tcp", targetAddr)
	}
	if err != nil {
		return nil, nil, err
	}
	if tcpConn, ok := conn.(*net.TCPConn); ok {
		_ = tcpConn.SetNoDelay(true)
		_ = tcpConn.SetKeepAlive(true)
		_ = tcpConn.SetKeepAlivePeriod(config.KeepAlivePeriod)
	}
	// Buffer large enough for high-throughput and long messages (256 KB)
	reader := bufio.NewReaderSize(conn, config.TCPBuffer)
	return conn, reader, nil
}

func (p *Pool) GetOrCreate(peerID, targetAddr string) (*PooledConn, error) {
	p.Mu.Lock()
	if pc, exists := p.Conns[targetAddr]; exists && pc.IsAlive {
		p.Mu.Unlock()
		return pc, nil
	}
	p.Mu.Unlock()

	conn, reader, err := p.DialTCP(targetAddr, config.PoolDialTimeout, peerID)
	if err != nil {
		return nil, err
	}

	pc := &PooledConn{
		PeerID:          peerID,
		TargetAddr:      targetAddr,
		Conn:            conn,
		Reader:          reader,
		CreatedAt:       time.Now(),
		LastUsedAt:      time.Now(),
		LastHeartbeatAt: time.Now(),
		IsAlive:         true,
	}

	p.Mu.Lock()
	if existing, ok := p.Conns[targetAddr]; ok && existing.IsAlive {
		p.Mu.Unlock()
		_ = conn.Close()
		return existing, nil
	}
	p.Conns[targetAddr] = pc
	if peerID != "" && peerID != targetAddr {
		p.Conns[peerID] = pc
	}
	p.Mu.Unlock()

	return pc, nil
}

func (p *Pool) Remove(target string) {
	p.Mu.RLock()
	pc := p.Conns[target]
	p.Mu.RUnlock()
	if pc != nil {
		p.RemoveConnection(pc)
	}
}

// RemoveConnection detaches only this generation; an older send must not evict a replacement.
func (p *Pool) RemoveConnection(pc *PooledConn) {
	p.Mu.Lock()
	for alias, current := range p.Conns {
		if current == pc {
			delete(p.Conns, alias)
		}
	}
	p.Mu.Unlock()
	if pc.Conn != nil {
		_ = pc.Conn.Close()
	}
	pc.Mu.Lock()
	pc.IsAlive = false
	pc.Mu.Unlock()
}
func (p *Pool) ResetAll() {
	p.Mu.Lock()
	unique := make(map[*PooledConn]bool)
	for _, pc := range p.Conns {
		if pc != nil {
			unique[pc] = true
		}
	}
	p.Conns = make(map[string]*PooledConn)
	p.Mu.Unlock()
	for pc := range unique {
		if pc.Conn != nil {
			_ = pc.Conn.Close()
		}
		pc.Mu.Lock()
		pc.IsAlive = false
		pc.Mu.Unlock()
	}
	log.Printf("[P2P-Pool] Reset all pooled connections.")
}

func (p *Pool) Prewarm(peerID, targetAddr string) {
	go func() {
		p.Mu.RLock()
		if pc, exists := p.Conns[targetAddr]; exists && pc.IsAlive {
			p.Mu.RUnlock()
			return
		}
		p.Mu.RUnlock()

		pc, err := p.GetOrCreate(peerID, targetAddr)
		if err == nil && pc != nil {
			log.Printf("[P2P-Pool] Successfully pre-warmed connection to %s (%s)", peerID, targetAddr)
		}
	}()
}

func (p *Pool) Count() int {
	p.Mu.RLock()
	defer p.Mu.RUnlock()
	seen := make(map[*PooledConn]bool)
	for _, pc := range p.Conns {
		if pc != nil && pc.IsAlive {
			seen[pc] = true
		}
	}
	return len(seen)
}

// KNOWN-DEFECT: statistics read mutable connection fields without their mutex (fix in Step 3)
func (p *Pool) GetStats() []domain.ConnectionPoolStats {
	p.Mu.RLock()
	defer p.Mu.RUnlock()
	now := time.Now()
	seen := make(map[*PooledConn]bool)
	stats := make([]domain.ConnectionPoolStats, 0)

	for _, pc := range p.Conns {
		if pc == nil || seen[pc] {
			continue
		}
		seen[pc] = true
		status := "HEALTHY"
		if !pc.IsAlive {
			status = "CLOSED"
		} else if pc.MissedPings > 0 {
			status = "DEGRADED"
		}

		stats = append(stats, domain.ConnectionPoolStats{
			PeerID:            pc.PeerID,
			TargetAddr:        pc.TargetAddr,
			AgeSeconds:        int64(now.Sub(pc.CreatedAt).Seconds()),
			IdleSeconds:       int64(now.Sub(pc.LastUsedAt).Seconds()),
			LastHeartbeatTime: pc.LastHeartbeatAt.Format("15:04:05"),
			MissedPings:       pc.MissedPings,
			RoundTripMs:       pc.LastRTTMs,
			Status:            status,
		})
	}
	return stats
}

// Lookup snapshots a connection pointer without taking its transaction lock.
func (p *Pool) Lookup(key string) (*PooledConn, bool) {
	p.Mu.RLock()
	defer p.Mu.RUnlock()
	pc, ok := p.Conns[key]
	return pc, ok && pc != nil
}
