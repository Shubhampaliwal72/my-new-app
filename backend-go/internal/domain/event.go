package domain

// Event preserves the hub's existing topic/payload envelope. Concrete payload JSON
// is kept intact, including maps used by legacy typing and clear notifications.
type Event struct {
	Destination string
	Payload     interface{}
}

const (
	TopicMessages = "/topic/messages"
	TopicPeers    = "/topic/peers"
	TopicTyping   = "/topic/typing"
	TopicProfile  = "/topic/profile"
	TopicCleared  = "/topic/messages/cleared"
)
