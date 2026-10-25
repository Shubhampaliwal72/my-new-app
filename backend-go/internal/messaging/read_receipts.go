package messaging

import "github.com/yourname/messenger-backend/internal/domain"

// A receipt may advance only the matching outgoing message in this peer's chat.
func (t *Service) ApplyReadReceipt(peer, id string) {
	for _, m := range t.Store.GetMessages(peer) {
		if m.ID != id || !m.Outgoing || !domain.CanTransition(m.Status, "READ") {
			continue
		}
		m.Status = "READ"
		m.ErrorMessage = ""
		t.Store.UpdateMessage(m)
		t.Publisher.BroadcastTopic("/topic/messages", m)
		return
	}
}
