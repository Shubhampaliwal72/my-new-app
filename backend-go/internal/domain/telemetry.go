package domain

type DiscoveryTelemetry struct {
	LastSent, LastReceived, StartTimeMS      int64
	LastRecvIP, LastRecvType, LastSentTarget string
	DistinctCount                            int
	PacketsSent, PacketsRecv                 uint64
	BindFailed, Bound, AppearOffline         bool
}
