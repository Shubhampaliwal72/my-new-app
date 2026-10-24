package domain

// TypingEvent shares the common shape. Callers append transport diagnostics only
// on the paths which already sent them; UDP, TCP and local HTTP remain distinct.
func TypingEvent(peerID, from, senderIP, target string, typing bool, timestamp int64) map[string]interface{} {
	return map[string]interface{}{"peerId": peerID, "from": from, "senderIp": senderIP, "targetPeerId": target, "isTyping": typing, "event": "typing", "timestamp": timestamp}
}
