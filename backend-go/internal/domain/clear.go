package domain

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
)

const ClearVersion = 1
const MaxClearRecords = 12288

type ClearContext struct {
	Owner, Remote, Peer, Pairing string
}

type ClearRequest struct {
	Kind      string `json:"kind"`
	Version   int    `json:"version"`
	Action    string `json:"action"`
	ID        string `json:"requestId"`
	Sender    string `json:"senderDeviceId"`
	Recipient string `json:"recipientDeviceId"`
	Pairing   string `json:"pairingId"`
	Sequence  string `json:"sequence"`
	Token     string `json:"scopeToken,omitempty"`
	Digest    string `json:"scopeDigest,omitempty"`
}

type ClearReply struct {
	ClearRequest
	Result string `json:"result"`
	Count  int    `json:"count"`
	Error  string `json:"error,omitempty"`
}

type ClearOperation struct {
	Request      ClearRequest `json:"request"`
	Peer         string       `json:"peer"`
	Scope        string       `json:"scope"`
	Keys         []string     `json:"keys"`
	Instances    []string     `json:"instances"`
	Token        string       `json:"token"`
	Digest       string       `json:"digest"`
	ExpiresAt    int64        `json:"expiresAt"`
	PendingUntil int64        `json:"pendingUntil,omitempty"`
	State        string       `json:"state"`
	RemoteToken  string       `json:"remoteToken,omitempty"`
	RemoteDigest string       `json:"remoteDigest,omitempty"`
	RemoteCount  int          `json:"remoteCount"`
	LocalCleared bool         `json:"localCleared"`
}

type ClearState struct {
	Cleared    map[string]uint64            `json:"cleared"`
	Version    int                          `json:"version"`
	Epoch      string                       `json:"epoch"`
	Next       uint64                       `json:"next"`
	Owner      string                       `json:"owner,omitempty"`
	Instances  map[string]map[string]string `json:"instances"`
	Operations map[string]ClearOperation    `json:"operations"`
}

type ScopedHistory struct {
	Messages []LocalMessageView `json:"messages"`
	Epoch    string             `json:"epoch"`
	Through  string             `json:"through"`
}

type ClearView struct {
	ID            string `json:"requestId"`
	Revision      string `json:"revision"`
	Scope         string `json:"scope"`
	State         string `json:"state"`
	LocalCount    int    `json:"localCount"`
	PeerCount     int    `json:"peerCount"`
	LocalCleared  bool   `json:"localCleared"`
	PeerConfirmed bool   `json:"peerConfirmed"`
	ExpiresAt     int64  `json:"expiresAt"`
}

func ClearID() (string, error) {
	var data [16]byte
	_, err := rand.Read(data[:])
	return hex.EncodeToString(data[:]), err
}

func ClearHex(value string, size int) bool {
	data, err := hex.DecodeString(value)
	return err == nil && len(value) == size*2 && len(data) == size && hex.EncodeToString(data) == value
}

func ClearSequence(value string) (uint64, error) {
	n, err := strconv.ParseUint(value, 10, 64)
	if err != nil || n == 0 || strconv.FormatUint(n, 10) != value {
		return 0, fmt.Errorf("invalid clear operation sequence")
	}
	return n, nil
}

func ClearDevice(value string) bool {
	return len(value) == 74 && value[:10] == "device-v1-" && ClearHex(value[10:], 32)
}

func (r ClearRequest) Validate() error {
	_, err := ClearSequence(r.Sequence)
	if err != nil || r.Version != ClearVersion || r.Kind != "clear-conversation" || !ClearHex(r.ID, 16) || !ClearDevice(r.Sender) || !ClearDevice(r.Recipient) || r.Sender == r.Recipient || !ClearHex(r.Pairing, 32) {
		return fmt.Errorf("invalid clear operation identity or version")
	}
	if r.Action != "prepare" && r.Action != "commit" {
		return fmt.Errorf("unsupported clear operation")
	}
	if r.Action == "prepare" && (r.Token != "" || r.Digest != "") || r.Action == "commit" && (!ClearHex(r.Token, 16) || !ClearHex(r.Digest, 32)) {
		return fmt.Errorf("invalid clear scope")
	}
	return nil
}

func ClearScopeDigest(r ClearRequest, token string, instances []string) string {
	r.Action, r.Token, r.Digest = "prepare", "", ""
	if len(instances) == 0 {
		instances = nil
	}
	data, _ := json.Marshal(struct {
		Domain    string
		Request   ClearRequest
		Token     string
		Instances []string
	}{"lymora-clear-scope-v1", r, token, instances})
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func ClearOperationView(op ClearOperation) ClearView {
	return ClearView{ID: op.Request.ID, Revision: op.Request.Sequence, Scope: op.Scope, State: op.State, LocalCount: len(op.Instances), PeerCount: op.RemoteCount, LocalCleared: op.LocalCleared, PeerConfirmed: op.Scope == "everyone" && op.State == "confirmed", ExpiresAt: op.ExpiresAt}
}
