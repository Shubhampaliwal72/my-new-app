package protocol

import (
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
)

const Version = 3
const ACKDelivered = "{\"status\":\"DELIVERED\"}\n" // Historical fixture constant; never sent by v2.
const ACKOK = "{\"status\":\"OK\"}\n"               // Historical fixture constant; never sent by v2.
const Ping = "PING"
const Pong = "PONG"
const Typing = "TYPING"
const Receipt = "READ_RECEIPT"
const Clear = "CLEAR_CHAT"

type Acknowledgement struct {
	ProtocolVersion int    `json:"protocolVersion"`
	Type            string `json:"type"`
	ID              string `json:"id"`
	Status          string `json:"status"`
}

func ACK(id, status string) []byte {
	b, _ := EncodeFrame(Acknowledgement{Version, "ACK", id, status})
	return b
}
func ValidateACK(data []byte, id, status string) error {
	var ack Acknowledgement
	if err := json.Unmarshal(data, &ack); err != nil {
		return domain.ConnectionFailure{Code: "PROTOCOL_UNCONFIRMED", Reason: "invalid ACK JSON", Cause: err}
	}
	if ack.ProtocolVersion != Version || ack.Type != "ACK" || ack.ID != id || ack.Status != status {
		return domain.ConnectionFailure{Code: "PROTOCOL_UNCONFIRMED", Reason: fmt.Sprintf("unexpected ACK version/type/id/status: %+v", ack)}
	}
	return nil
}
func EncodeFrame(message interface{}) ([]byte, error) {
	switch m := message.(type) {
	case *domain.MessagePayload:
		copy := *m
		copy.HistoryInstance, copy.ErrorCode, copy.ErrorMessage = "", "", ""
		copy.ProtocolVersion = Version
		stripEditPrivate(&copy)
		message = copy
	case domain.MessagePayload:
		m.HistoryInstance, m.ErrorCode, m.ErrorMessage = "", "", ""
		m.ProtocolVersion = Version
		stripEditPrivate(&m)
		message = m
	}
	data, err := json.Marshal(message)
	if err != nil {
		return nil, err
	}
	return append(data, '\n'), nil
}

func stripEditPrivate(m *domain.MessagePayload) {
	m.DeleteProvenance = nil
	m.WithdrawalKey = ""
	m.EditProvenance = nil
	if m.GroupEnvelope != nil && m.GroupEnvelope.Message != nil {
		e := *m.GroupEnvelope
		message := *e.Message
		message.DeleteProvenance = nil
		message.WithdrawalKey = ""
		message.EditProvenance = nil
		e.Message = &message
		m.GroupEnvelope = &e
	}
}
func DecodeFrame(data []byte) (domain.MessagePayload, error) {
	var m domain.MessagePayload
	err := json.Unmarshal(data, &m)
	return m, err
}
