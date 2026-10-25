package integration

import (
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

type networkDouble struct {
	failure      error
	attempts     int
	events       []domain.Event
	backoffCalls []int
}

func (n *networkDouble) ResolveTargetPeer(target string) (*domain.Peer, string, error) {
	return &domain.Peer{ID: target}, target, nil
}
func (n *networkDouble) AttemptDirectSendObserved(m *domain.MessagePayload, _ *diagnostics.Trace) error {
	return n.AttemptDirectSend(m)
}
func (n *networkDouble) AttemptDirectSend(*domain.MessagePayload) error {
	n.attempts++
	return n.failure
}
func (n *networkDouble) SendTypingDirect(_ string, _ []byte, m *domain.MessagePayload) (*domain.MessagePayload, error) {
	return m, nil
}
func (n *networkDouble) DispatchMessage(string, string, string, string, time.Time, *diagnostics.Trace) (*domain.MessagePayload, error) {
	return nil, nil
}
func (n *networkDouble) BroadcastTopic(topic string, payload interface{}) {
	n.events = append(n.events, domain.Event{Destination: topic, Payload: payload})
}
func (n *networkDouble) Delay(attempt int) time.Duration {
	n.backoffCalls = append(n.backoffCalls, attempt)
	return 37 * time.Millisecond
}
func (n *networkDouble) Remove(string)                          {}
func (n *networkDouble) ResetAll()                              {}
func (n *networkDouble) Prewarm(string, string)                 {}
func (n *networkDouble) Trigger()                               {}
func (n *networkDouble) Stop()                                  {}
func (n *networkDouble) Count() int                             { return 2 }
func (n *networkDouble) GetStats() []domain.ConnectionPoolStats { return nil }
func (n *networkDouble) RetryCount() int64                      { return 0 }
func (n *networkDouble) Bound() bool                            { return true }
func (n *networkDouble) GetConnectedClientsCount() int          { return 1 }

type discoveryDouble struct {
	announcements []string
	offline       bool
}

func (d *discoveryDouble) BroadcastPresence(kind string) {
	d.announcements = append(d.announcements, kind)
}
func (d *discoveryDouble) SendDirectPresence(string, string)                         {}
func (d *discoveryDouble) TriggerSubnetSweep()                                       {}
func (d *discoveryDouble) SetAppearOffline(value bool)                               { d.offline = value }
func (d *discoveryDouble) IsAppearOffline() bool                                     { return d.offline }
func (d *discoveryDouble) AddManualPeer(domain.ManualPeerRequest) *domain.Peer       { return nil }
func (d *discoveryDouble) SendDirectTyping(string, bool, string, *diagnostics.Trace) {}
func (d *discoveryDouble) Telemetry() domain.DiscoveryTelemetry                      { return domain.DiscoveryTelemetry{} }

func (n *networkDouble) EnqueueMessage(*domain.MessagePayload, *diagnostics.Trace) bool {
	n.attempts++
	return true
}
