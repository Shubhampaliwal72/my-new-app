package domain

// Local edits are display overrides, never authoritative author edits or LAN events.
type LocalMessageEdit struct {
	Body     string `json:"body"`
	Revision uint64 `json:"revision"`
	EditedAt int64  `json:"editedAt"`
}
type LocalEditRequest struct {
	PeerID           string `json:"peerId"`
	MessageID        string `json:"messageId"`
	Body             string `json:"body"`
	ExpectedRevision uint64 `json:"expectedRevision"`
}

// Views are serialized only by local APIs. Transport continues to use the original models.
type LocalMessageView struct {
	SharedDelete *SharedDeleteView `json:"sharedDelete,omitempty"`
	MessagePayload
	LocalEdit        *LocalMessageEdit `json:"localEdit,omitempty"`
	SharedEdit       *SharedEditView   `json:"sharedEdit,omitempty"`
	Reactions        []ReactionView    `json:"reactions,omitempty"`
	ReactionEligible bool              `json:"reactionEligible,omitempty"`
	SharedPin        PinView           `json:"sharedPin,omitempty"`
	PinEligible      bool              `json:"pinEligible,omitempty"`
}

func (m LocalMessageView) DisplayBody() string {
	if m.WithdrawalKey != "" || m.SharedDelete != nil && m.SharedDelete.Terminal {
		return ""
	}
	if m.LocalEdit != nil {
		return m.LocalEdit.Body
	}
	if m.SharedEdit != nil && m.SharedEdit.Revision != "0" {
		return m.SharedEdit.Body
	}
	return m.Body
}

type LocalGroupMessageView struct {
	SharedDelete *SharedDeleteView `json:"sharedDelete,omitempty"`
	GroupMessage
	LocalEdit        *LocalMessageEdit `json:"localEdit,omitempty"`
	SharedEdit       *SharedEditView   `json:"sharedEdit,omitempty"`
	DeletedAt        int64             `json:"deletedAt,omitempty"`
	Reactions        []ReactionView    `json:"reactions,omitempty"`
	ReactionEligible bool              `json:"reactionEligible,omitempty"`
	SharedPin        PinView           `json:"sharedPin,omitempty"`
	PinEligible      bool              `json:"pinEligible,omitempty"`
}
