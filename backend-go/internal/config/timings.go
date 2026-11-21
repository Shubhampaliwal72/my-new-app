package config

import (
	"time"
)

// These are compatibility values, not latency targets or measured timings.
const (
	PersistenceDebounce      = time.Second
	ContentDuplicateWindowMS = 6000
	DefaultHistoryPage       = 50
	HopCapacity              = 50
	UDPBuffer                = 4096
	UDPRetryPause            = 100 * time.Millisecond
	InitialSweepDelay        = 500 * time.Millisecond
	InitialSweepPeriod       = 6 * time.Second
	SteadySweepPeriod        = 30 * time.Second
	InitialSweepWindow       = 60 * time.Second
	PresenceReplyPeriod      = 2500 * time.Millisecond
	KeepAlivePeriod          = 15 * time.Second
	TCPBuffer                = 256 * 1024
	PoolDialTimeout          = 2 * time.Second
	FreshDialTimeout         = 1500 * time.Millisecond
	MessageDeadline          = 2500 * time.Millisecond
	HeartbeatPeriod          = 10 * time.Second
	HeartbeatIdle            = 8 * time.Second
	HeartbeatDeadline        = 2 * time.Second
	DispatcherBuffer         = 64
	DispatcherAdmission      = 4 * time.Second
	DedupCapacity            = 1000
	TypingPeriod             = 3 * time.Second
	TypingWriteDeadline      = 500 * time.Millisecond
	TypingFallbackDial       = 800 * time.Millisecond
	OutboxPeriod             = 400 * time.Millisecond
	// OutboxExpiryMS is reserved for short-lived control operations such as
	// legacy clear delivery. Ordinary user content has a longer bounded retry
	// window so a temporarily offline device can reconnect without manual action.
	OutboxExpiryMS        = 30000
	MessageOutboxExpiryMS = 24 * 60 * 60 * 1000
	FileOutboxExpiryMS    = 7 * 24 * 60 * 60 * 1000
	OfflineRetryMS        = 4000
	InboundIdle           = 60 * time.Second
	AcceptRetryPause      = 50 * time.Millisecond
	ReceiptDeadline       = 2 * time.Second
	HubBuffer             = 512
	ClientBuffer          = 256
	HubControlBuffer      = 64
	WSHeartbeat           = 10 * time.Second
	WSWriteDeadline       = 5 * time.Second
	HTTPHeaderTimeout     = 5 * time.Second
	HTTPIdleTimeout       = 120 * time.Second
	InterfacePollPeriod   = 5 * time.Second
	TraceCapacity         = 20
	TracePhaseCapacity    = 120
	TraceErrorCapacity    = 10
	ObservationCapacity   = 100
	ObservationBodyLimit  = 8192
)

const (
	BackoffFirst  = 500 * time.Millisecond
	BackoffSecond = time.Second
	BackoffThird  = 2 * time.Second
	BackoffLater  = 5 * time.Second
)

const (
	ObservationEventIDBytes = 200
	ObservationDetailBytes  = 2000
)

const (
	SweepDatagramPause = 2 * time.Millisecond
	SweepProbeTimeout  = 250 * time.Millisecond
	SweepConcurrency   = 8
)
