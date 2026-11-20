package domain

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
)

const PinFrameLimit = 16 * 1024
const PinRecordLimit = 20000

type PinActorState struct {
	Counter   string `json:"counter"`
	Operation string `json:"operation"`
	Active    bool   `json:"active"`
}

type PinTargetState struct {
	Original     string                   `json:"original"`
	Scope        string                   `json:"scope"`
	Peer         string                   `json:"peer"`
	Conversation string                   `json:"conversation"`
	MessageID    string                   `json:"messageId"`
	Author       string                   `json:"author"`
	Recipient    string                   `json:"recipient,omitempty"`
	Group        *Group                   `json:"group,omitempty"`
	Actors       map[string]PinActorState `json:"actors"`
}

type PinRequest struct {
	Kind          string `json:"kind"`
	Version       int    `json:"version"`
	Operation     string `json:"operation"`
	Original      string `json:"original"`
	MessageID     string `json:"messageId"`
	Scope         string `json:"scope"`
	Conversation  string `json:"conversation"`
	Actor         string `json:"actor"`
	Recipient     string `json:"recipient"`
	Pairing       string `json:"pairing"`
	GroupRevision string `json:"groupRevision"`
	Counter       string `json:"counter"`
	Active        bool   `json:"active"`
}

func (r PinRequest) Validate() error {
	counter, err := strconv.ParseUint(r.Counter, 10, 64)
	revision, revErr := strconv.ParseUint(r.GroupRevision, 10, 64)
	if err != nil || counter == 0 || strconv.FormatUint(counter, 10) != r.Counter || revErr != nil || strconv.FormatUint(revision, 10) != r.GroupRevision || r.Kind != "shared-pin" || r.Version != 1 || !ClearHex(r.Operation, 16) || !ClearHex(r.Original, 32) || r.MessageID == "" || len(r.MessageID) > 200 || !ClearDevice(r.Actor) || !ClearDevice(r.Recipient) || r.Actor == r.Recipient || !ClearHex(r.Pairing, 32) {
		return fmt.Errorf("invalid pin event")
	}
	if r.Scope == "direct" && revision == 0 && r.Conversation == DirectPinConversation(r.Actor, r.Recipient) {
		return nil
	}
	if r.Scope == "group" && revision > 0 && ClearHex(r.Conversation, 16) {
		return nil
	}
	return fmt.Errorf("invalid pin scope")
}

type PinOutbox struct {
	Request PinRequest `json:"request"`
	State   string     `json:"state"`
	Result  string     `json:"result,omitempty"`
}
type SharedPinState struct {
	Version int                       `json:"version"`
	Targets map[string]PinTargetState `json:"targets"`
	Outbox  map[string]PinOutbox      `json:"outbox"`
}
type PinView struct {
	Pinned     bool   `json:"pinned"`
	PinnedByMe bool   `json:"pinnedByMe"`
	Count      int    `json:"count"`
	State      string `json:"state"`
	Confirmed  int    `json:"confirmed"`
	Intended   int    `json:"intended"`
}
type PinSave struct {
	PeerID    string `json:"peerId"`
	MessageID string `json:"messageId"`
	Active    bool   `json:"active"`
}
type PinReply struct {
	Request PinRequest `json:"request"`
	Result  string     `json:"result"`
}

type PinRepository interface {
	PinEvidence(string, string) (PinTargetState, string, error)
	QueueSharedPin(string, PinTargetState, PinSave, map[string]ClearContext, uint64) error
	CheckSharedPin(PinRequest) error
	PendingSharedPins() []PinRequest
	MarkSharedPin(PinRequest, string) (bool, error)
	ReceiveSharedPin(ClearContext, PinRequest) (string, error)
	PinView(string, string) PinView
	PinPeerForOriginal(string) (string, bool)
}

func DirectPinConversation(a, b string) string {
	ids := []string{a, b}
	sort.Strings(ids)
	return "direct:" + ids[0] + ":" + ids[1]
}
func PinActorKey(actor string) string { return strings.ToLower(actor) }

func CopySharedPins(s *SharedPinState) *SharedPinState {
	c := &SharedPinState{Version: 1, Targets: map[string]PinTargetState{}, Outbox: map[string]PinOutbox{}}
	if s == nil {
		return c
	}
	c.Version = s.Version
	for key, target := range s.Targets {
		target.Group = CopyGroupPointer(target.Group)
		actors := map[string]PinActorState{}
		for actor, value := range target.Actors {
			actors[actor] = value
		}
		target.Actors = actors
		c.Targets[key] = target
	}
	for key, value := range s.Outbox {
		c.Outbox[key] = value
	}
	return c
}
