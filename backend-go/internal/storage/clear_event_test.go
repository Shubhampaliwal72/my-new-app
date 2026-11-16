package storage

import (
	"strings"
	"testing"

	"github.com/yourname/messenger-backend/internal/domain"
)

type clearEventRecorder struct{ message *domain.MessagePayload }

func (*clearEventRecorder) Lookup(interface{}) domain.Trace    { return domain.NoTrace{} }
func (*clearEventRecorder) DiskFlushed(*domain.MessagePayload) {}

func (r *clearEventRecorder) BroadcastTopic(topic string, value interface{}) {
	if topic == "/topic/messages" {
		r.message, _ = value.(*domain.MessagePayload)
	}
}

func TestClearLiveMessageEventsCarryReceiverOwnedInstances(t *testing.T) {
	s, ctx := clearFixture(t, t.TempDir())
	r := &clearEventRecorder{}
	s.WSHub = r
	s.Diagnostics = r
	m := &domain.MessagePayload{ID: "live", Type: "text", Body: "new arrival", SenderPeerID: ctx.Peer, HistoryInstance: "untrusted-peer-marker"}
	if !s.InsertMemory(ctx.Peer, m) {
		t.Fatal("insert failed")
	}
	s.PublishStored(m)
	if r.message == nil || !strings.HasPrefix(r.message.HistoryInstance, s.Clear.Epoch+"-") {
		t.Fatal("event lost the receiver-owned boundary marker")
	}
	m.Body = "caller mutation"
	if r.message.Body != "new arrival" {
		t.Fatal("event aliases caller")
	}
}
