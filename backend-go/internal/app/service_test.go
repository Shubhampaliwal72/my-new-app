package app

import (
	"context"
	"github.com/yourname/messenger-backend/internal/config"
	"github.com/yourname/messenger-backend/internal/diagnostics"
	"github.com/yourname/messenger-backend/internal/domain"
	"net/http"
	"reflect"
	"testing"
	"time"
)

type memoryRepository struct {
	domain.State
	reads []string
	saved bool
}

func (r *memoryRepository) View() *domain.State { return &r.State }
func (r *memoryRepository) GetSelfPeer() *domain.Peer {
	return &domain.Peer{IPAddress: "192.0.2.10", TCPPort: 8889, DisplayName: r.Profile.DisplayName}
}
func (r *memoryRepository) GetAllPeers() []*domain.Peer                 { return nil }
func (r *memoryRepository) GetOnlinePeers() []*domain.Peer              { return nil }
func (r *memoryRepository) GetMessages(string) []*domain.MessagePayload { return nil }
func (r *memoryRepository) MarkRead(peer string)                        { r.reads = append(r.reads, peer) }
func (r *memoryRepository) ClearMessages(string)                        {}
func (r *memoryRepository) SaveToDisk()                                 { r.saved = true }
func (r *memoryRepository) UpdateActiveIP(ip string)                    { r.Profile.IPAddress = ip }

type deliveryRecorder struct {
	calls   []string
	payload map[string]interface{}
}

func (d *deliveryRecorder) BroadcastPresence(kind string)                       { d.calls = append(d.calls, kind) }
func (d *deliveryRecorder) SendDirectPresence(string, string)                   {}
func (d *deliveryRecorder) TriggerSubnetSweep()                                 {}
func (d *deliveryRecorder) SetAppearOffline(bool)                               {}
func (d *deliveryRecorder) IsAppearOffline() bool                               { return false }
func (d *deliveryRecorder) AddManualPeer(domain.ManualPeerRequest) *domain.Peer { return nil }
func (d *deliveryRecorder) SendDirectTyping(ip string, typing bool, target string, _ *diagnostics.Trace) {
	d.calls = append(d.calls, "UDP:"+ip)
}
func (d *deliveryRecorder) QueueTyping(target string, typing bool, id string) {
	d.calls = append(d.calls, "TCP:"+target)
}
func (d *deliveryRecorder) BroadcastTopic(topic string, payload interface{}) {
	d.calls = append(d.calls, topic)
	d.payload = payload.(map[string]interface{})
}
func (d *deliveryRecorder) Prewarm(string)                 {}
func (d *deliveryRecorder) SendReadReceipt(string, string) {}
func (d *deliveryRecorder) ResetAll()                      {}
func (d *deliveryRecorder) SendMessage(string, string, string, string) (*domain.MessagePayload, error) {
	return nil, nil
}
func (d *deliveryRecorder) SendMessageObserved(string, string, string, string, string, ...time.Time) (*domain.MessagePayload, error) {
	return nil, nil
}
func (d *deliveryRecorder) ResolveLocalIPv4() string                 { return "" }
func (d *deliveryRecorder) GetAllAdapters() []map[string]interface{} { return nil }
func (d *deliveryRecorder) ProbeTCP(string, int, time.Duration, *domain.Peer, string) (bool, string) {
	return false, ""
}
func (d *deliveryRecorder) Collect() map[string]interface{}                    { return nil }
func (d *deliveryRecorder) HandleWebSocket(http.ResponseWriter, *http.Request) {}

type observationRecorder struct{ *diagnostics.Log }

func (d observationRecorder) RecordObservation(o domain.ClientObservation) bool {
	return d.Log.RecordObservation(o)
}

func TestFacadeKeepsBothTypingPathsAndLocalShape(t *testing.T) {
	repo := &memoryRepository{}
	delivery := &deliveryRecorder{}
	log := diagnostics.New(diagnostics.Limits{Traces: 20, Phases: 120, Errors: 10})
	s := &Service{Context: context.Background(), Config: config.New("test"), Store: repo, Discovery: delivery, Typing: delivery, Publisher: delivery, Log: observationRecorder{log}}
	s.SetTyping("test-id", "192.0.2.20:8889", true, time.Now())
	want := []string{"/topic/typing", "UDP:192.0.2.20", "TCP:192.0.2.20:8889"}
	if !reflect.DeepEqual(delivery.calls, want) {
		t.Fatalf("delivery order: %v", delivery.calls)
	}
	if delivery.payload["isTyping"] != true || delivery.payload["targetPeerId"] != "192.0.2.20:8889" {
		t.Fatal(delivery.payload)
	}
	if _, ok := delivery.payload["diagnosticId"]; ok {
		t.Fatal("local event gained transport-only diagnostics")
	}
	delivery.calls = nil
	s.SetTyping("stopped", "self-station", false, time.Now())
	if !reflect.DeepEqual(delivery.calls, []string{"/topic/typing"}) {
		t.Fatal(delivery.calls)
	}
}

func TestFacadeProfileWritesBeforeAnnouncement(t *testing.T) {
	repo := &memoryRepository{}
	delivery := &deliveryRecorder{}
	s := &Service{Store: repo, Discovery: delivery}
	override := "192.0.2.8"
	s.UpdateProfile(ProfileUpdate{DisplayName: "Station", ManualIPOverride: &override})
	if !repo.saved || repo.Profile.DisplayName != "Station" || repo.Profile.ManualIPOverride != override {
		t.Fatal("profile update not persisted")
	}
	if !reflect.DeepEqual(delivery.calls, []string{"ONLINE"}) {
		t.Fatal(delivery.calls)
	}
}

// Compile-time fakes keep each consumer interface substitutable without sockets.
var (
	_ Repository        = (*memoryRepository)(nil)
	_ Discovery         = (*deliveryRecorder)(nil)
	_ Sender            = (*deliveryRecorder)(nil)
	_ TypingSender      = (*deliveryRecorder)(nil)
	_ ConnectionControl = (*deliveryRecorder)(nil)
	_ PoolControl       = (*deliveryRecorder)(nil)
	_ Publisher         = (*deliveryRecorder)(nil)
	_ NetworkInfo       = (*deliveryRecorder)(nil)
	_ Prober            = (*deliveryRecorder)(nil)
	_ Snapshot          = (*deliveryRecorder)(nil)
	_ WebSocket         = (*deliveryRecorder)(nil)
	_ Observer          = observationRecorder{}
)
