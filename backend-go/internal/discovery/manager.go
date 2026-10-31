package discovery

import (
	"context"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"sync"
	"sync/atomic"
	"time"
)

type IdentityStore interface {
	GetSelfPeer() *domain.Peer
	GetActiveIP() string
	IsSelfPeer(string, int) bool
}
type PeerRegistry interface {
	View() *domain.State
	UpsertPeer(*domain.Peer) bool
	GetAllPeers() []*domain.Peer
}
type PeerPruner interface{ PruneStalePeers(time.Duration) }
type PeerStore interface {
	IdentityStore
	PeerRegistry
	PeerPruner
}
type LearningStore interface {
	View() *domain.State
	IsSelfPeer(string, int) bool
}
type Publisher interface{ BroadcastTopic(string, interface{}) }
type Prewarmer interface{ Prewarm(string) }
type Prober interface {
	ProbeTCP(string, int, time.Duration, *domain.Peer, string) (bool, string)
}
type ProbeFunc func(string, int, time.Duration, *domain.Peer, string) (bool, string)

func (f ProbeFunc) ProbeTCP(ip string, port int, timeout time.Duration, self *domain.Peer, instance string) (bool, string) {
	return f(ip, port, timeout, self, instance)
}

type Request struct {
	PacketType            string
	Manual                domain.ManualPeerRequest
	RemoteIP, DisplayName string
}
type Strategy interface {
	Discover(context.Context, Request) *domain.Peer
}
type Strategies struct{ Broadcast, Sweep, Manual, Learn Strategy }
type BroadcastStrategy struct{ Manager *Manager }
type SweepStrategy struct{ Manager *Manager }
type ManualStrategy struct{ Manager *Manager }
type LearnFromTCP struct {
	Cfg   config.Config
	Store LearningStore
}

// KNOWN-DEFECT: legacy jobs use stop channels but detached operations are not joined (fix in Step 3)
type Manager struct {
	SecurityHints                            interface{ Hint(string, string) }
	Context                                  context.Context
	Cfg                                      config.Config
	Store                                    PeerStore
	Publisher                                Publisher
	Prober                                   Prober
	Prewarmer                                Prewarmer
	Diagnostics                              *diagnostics.Log
	Strategies                               Strategies
	Conn                                     *net.UDPConn
	IsSweeping                               atomic.Bool
	AppearOffline                            atomic.Bool
	LastSent, LastReceived                   atomic.Int64
	PacketsSent, PacketsRecv                 atomic.Uint64
	BindFailed                               atomic.Bool
	StartTimeMs                              int64
	TelemetryMu                              sync.RWMutex
	LastRecvIP, LastRecvType, LastSentTarget string
	DistinctSourceIPs                        map[string]int64
	LastReplySent                            map[string]int64
	SourcePorts                              map[string]int
	StopChan                                 chan struct{}
}

func New(ctx context.Context, cfg config.Config, store PeerStore, log *diagnostics.Log, publisher Publisher, prober Prober) *Manager {
	return &Manager{Context: ctx, Cfg: cfg, Store: store, Diagnostics: log, Publisher: publisher, Prober: prober, StartTimeMs: time.Now().UnixMilli(), DistinctSourceIPs: make(map[string]int64), LastReplySent: make(map[string]int64), SourcePorts: make(map[string]int), StopChan: make(chan struct{})}
}
func (u *Manager) BroadcastPresence(kind string) {
	u.Strategies.Broadcast.Discover(u.Context, Request{PacketType: kind})
}
func (u *Manager) TriggerSubnetSweep() { u.Strategies.Sweep.Discover(u.Context, Request{}) }
func (u *Manager) AddManualPeer(request domain.ManualPeerRequest) *domain.Peer {
	return u.Strategies.Manual.Discover(u.Context, Request{Manual: request})
}
func (u *Manager) RegisterTCPPeer(ip, name string) string {
	peer := u.Strategies.Learn.Discover(u.Context, Request{RemoteIP: ip, DisplayName: name})
	if peer == nil {
		return ""
	}
	return peer.ID
}
