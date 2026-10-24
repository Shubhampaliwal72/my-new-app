package domain

// HopTimings tracks millisecond breakdown across sender and receiver hops
type HopTimings struct {
	MessageID            string `json:"messageId"`
	SenderUIRecvToDialMs int64  `json:"senderUiRecvToDialMs"`
	SenderDialMs         int64  `json:"senderDialMs"`
	SenderWriteMs        int64  `json:"senderWriteMs"`
	SenderAckMs          int64  `json:"senderAckMs"`
	SenderTotalMs        int64  `json:"senderTotalMs"`
	ReceiverReadMs       int64  `json:"receiverReadMs"`
	ReceiverAckMs        int64  `json:"receiverAckMs"`
	ReceiverStoreMs      int64  `json:"receiverStoreMs"`
	ReceiverBroadcastMs  int64  `json:"receiverBroadcastMs"`
	ReceiverTotalMs      int64  `json:"receiverTotalMs"`
	RoundTripMs          int64  `json:"roundTripMs"`
	Timestamp            int64  `json:"timestamp"`
}
