package transport

import (
	"bufio"
	"net"
	"sync"
	"time"
)

type PooledConn struct {
	PeerID          string        `json:"-"`
	TargetAddr      string        `json:"-"`
	Conn            net.Conn      `json:"-"`
	Reader          *bufio.Reader `json:"-"`
	CreatedAt       time.Time     `json:"-"`
	LastUsedAt      time.Time     `json:"-"`
	LastHeartbeatAt time.Time     `json:"-"`
	LastRTTMs       int64         `json:"-"`
	MissedPings     int           `json:"-"`
	IsAlive         bool          `json:"-"`
	Mu              sync.Mutex    `json:"-"`
}
