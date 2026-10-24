package protocol

import (
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
)

const ACKDelivered = "{\"status\":\"DELIVERED\"}\n"
const ACKOK = "{\"status\":\"OK\"}\n"
const Ping = "PING"
const Pong = "PONG"
const Typing = "TYPING"
const Receipt = "READ_RECEIPT"
const Clear = "CLEAR_CHAT"

func EncodeFrame(message interface{}) ([]byte, error) {
	data, err := json.Marshal(message)
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}
func DecodeFrame(data []byte) (domain.MessagePayload, error) {
	var message domain.MessagePayload
	err := json.Unmarshal(data, &message)
	return message, err
}
