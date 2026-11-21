package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
)

const (
	TransferChunkSize             = 1 << 20
	TransferIncompleteLimit       = 64
	TransferPeerLimit             = 2
	TransferTerminalLimit         = 4096
	TransferDefaultBudget   int64 = 8 << 30
)

// TransferDescriptor is immutable and identical at both ends of one delivery.
// Group deliveries have a different ID for each recipient. No address is identity.
type TransferDescriptor struct {
	ID            string         `json:"id"`
	Sender        string         `json:"sender"`
	Recipient     string         `json:"recipient"`
	Pairing       string         `json:"pairing"`
	MessageID     string         `json:"messageId"`
	Occurrence    string         `json:"occurrence"`
	Conversation  string         `json:"conversation"`
	GroupRevision string         `json:"groupRevision,omitempty"`
	File          FileAttachment `json:"file"`
}

func (d TransferDescriptor) Validate() error {
	if !ClearHex(d.ID, 16) || !ClearDevice(d.Sender) || !ClearDevice(d.Recipient) || d.Sender == d.Recipient || !ClearHex(d.Pairing, 32) || !ClearHex(d.Occurrence, 16) || d.MessageID == "" || len(d.MessageID) > 200 || len(d.Conversation) > 256 || d.File.Validate() != nil || !ClearHex(d.File.SHA256, 32) {
		return fmt.Errorf("invalid transfer descriptor")
	}
	if d.GroupRevision == "" {
		if d.Conversation != DirectPinConversation(d.Sender, d.Recipient) {
			return fmt.Errorf("invalid direct transfer scope")
		}
	} else if _, err := ClearSequence(d.GroupRevision); err != nil || d.Conversation == "" {
		return fmt.Errorf("invalid group transfer scope")
	}
	return nil
}

func (d TransferDescriptor) Digest() string {
	b, _ := json.Marshal(d)
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

// DecimalBytes rejects noncanonical or overflowing counters at a wire boundary.
func DecimalBytes(value string) (int64, error) {
	n, err := strconv.ParseInt(value, 10, 64)
	if err != nil || n < 0 || strconv.FormatInt(n, 10) != value {
		return 0, fmt.Errorf("invalid byte offset")
	}
	return n, nil
}

type TransferControl struct {
	Counter   string `json:"counter"`
	Operation string `json:"operation"`
	Action    string `json:"action"`
}

type TransferCheckpoint interface {
	Progress() (int64, string)
	WriteChunk(int64, []byte, string) error
	Close() error
}

type TransferRecord struct {
	PublishIntent bool `json:"publishIntent,omitempty"`
	// Mode is empty for pre-mode records and means resumable. The only explicit
	// alternative is a user-authorized whole-file resend from byte zero.
	Mode                  string             `json:"mode,omitempty"`
	WholeFileAvailable    bool               `json:"wholeFileAvailable,omitempty"`
	Descriptor            TransferDescriptor `json:"descriptor"`
	Owner                 string             `json:"owner"`
	Peer                  string             `json:"peer"`
	Direction             string             `json:"direction"`
	State                 string             `json:"state"`
	SenderControl         TransferControl    `json:"senderControl"`
	RecipientControl      TransferControl    `json:"recipientControl"`
	ConfirmedLocalCounter string             `json:"confirmedLocalCounter,omitempty"`
	ControlError          string             `json:"controlError,omitempty"`
	HistoryEpoch          string             `json:"historyEpoch"`
	HistoryThrough        uint64             `json:"historyThrough"`
	Error                 string             `json:"error,omitempty"`
}

// TransferView contains only fields needed by the local transfer UI.
type TransferView struct {
	ID               string `json:"id"`
	MessageID        string `json:"messageId"`
	ConversationID   string `json:"conversationId"`
	Direction        string `json:"direction"`
	State            string `json:"state"`
	FileName         string `json:"fileName"`
	TotalBytes       int64  `json:"totalBytes"`
	ConfirmedBytes   int64  `json:"confirmedBytes"`
	ControlAction    string `json:"controlAction,omitempty"`
	ControlConfirmed bool   `json:"controlConfirmed"`
	ControlStatus    string `json:"controlStatus,omitempty"`
	Paused           bool   `json:"paused"`
	Mode             string `json:"mode,omitempty"`
	CanSendFromStart bool   `json:"canSendFromBeginning"`
	Error            string `json:"error,omitempty"`
}

func (r TransferRecord) Terminal() bool { return r.State == "completed" || r.State == "cancelled" }
func (r TransferRecord) Paused() bool {
	return r.SenderControl.Action == "pause" || r.RecipientControl.Action == "pause"
}
func (r TransferRecord) Remote() string {
	if r.Owner == r.Descriptor.Sender {
		return r.Descriptor.Recipient
	}
	return r.Descriptor.Sender
}

type TransferState struct {
	Version int                       `json:"version"`
	Budget  int64                     `json:"budget"`
	Records map[string]TransferRecord `json:"records"`
}

func CopyTransfers(state *TransferState) *TransferState {
	if state == nil {
		return &TransferState{Version: 1, Budget: TransferDefaultBudget, Records: map[string]TransferRecord{}}
	}
	c := *state
	c.Records = make(map[string]TransferRecord, len(state.Records))
	for k, v := range state.Records {
		c.Records[k] = v
	}
	return &c
}

func (s *TransferState) Validate() error {
	if s == nil || s.Version != 1 || s.Budget < 0 || s.Records == nil || len(s.Records) > TransferIncompleteLimit+TransferTerminalLimit {
		return fmt.Errorf("invalid transfer ledger; preserve history for recovery")
	}
	active, terminal := 0, 0
	peers := map[string]int{}
	for id, r := range s.Records {
		if id != r.Descriptor.ID || r.Descriptor.Validate() != nil || r.Peer == "" || len(r.Peer) > 256 || !ClearHex(r.HistoryEpoch, 16) || len(r.Error) > 512 || len(r.ControlError) > 512 {
			return fmt.Errorf("invalid transfer ledger record")
		}
		if r.Mode != "" && r.Mode != "resumable" && r.Mode != "from-beginning" || r.Mode == "from-beginning" && r.Direction != "send" || r.WholeFileAvailable && (r.Direction != "send" || r.Mode == "from-beginning") {
			return fmt.Errorf("invalid transfer compatibility mode")
		}
		if !(r.Direction == "send" && r.Owner == r.Descriptor.Sender || r.Direction == "receive" && r.Owner == r.Descriptor.Recipient) {
			return fmt.Errorf("invalid transfer owner")
		}
		switch r.State {
		case "interrupted", "active", "publishing", "completed", "cancelled", "needs-review":
		default:
			return fmt.Errorf("invalid transfer lifecycle")
		}
		for _, c := range []TransferControl{r.SenderControl, r.RecipientControl} {
			if c == (TransferControl{}) {
				continue
			}
			if _, err := ClearSequence(c.Counter); err != nil || !ClearHex(c.Operation, 16) || (c.Action != "pause" && c.Action != "resume" && c.Action != "cancel") {
				return fmt.Errorf("invalid transfer control")
			}
			if c.Action == "cancel" && r.State != "cancelled" {
				return fmt.Errorf("cancelled transfer revived")
			}
		}
		if r.ConfirmedLocalCounter != "" {
			n, err := ClearSequence(r.ConfirmedLocalCounter)
			local := r.SenderControl
			if r.Direction == "receive" {
				local = r.RecipientControl
			}
			current, _ := ClearSequence(local.Counter)
			if err != nil || n > current {
				return fmt.Errorf("invalid control confirmation")
			}
		}
		if r.Terminal() {
			terminal++
		} else {
			active++
			peers[r.Remote()]++
			if peers[r.Remote()] > TransferPeerLimit {
				return fmt.Errorf("too many retained transfers for device")
			}
		}
	}
	if active > TransferIncompleteLimit || terminal > TransferTerminalLimit {
		return fmt.Errorf("transfer ledger capacity exceeded")
	}
	return nil
}
