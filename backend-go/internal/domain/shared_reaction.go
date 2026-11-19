package domain

import (
	"fmt"
	"sort"
	"strconv"
	"strings"
)

const ReactionFrameLimit = 16 * 1024
const ReactionRecordLimit = 20000

func ValidReactionEmoji(value string) bool {
	switch value {
	case "👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉":
		return true
	default:
		return false
	}
}

type ReactionRequest struct {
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
	Emoji         string `json:"emoji"`
	Active        bool   `json:"active"`
}

func (r ReactionRequest) Validate() error {
	counter, err := strconv.ParseUint(r.Counter, 10, 64)
	revision, revErr := strconv.ParseUint(r.GroupRevision, 10, 64)
	if err != nil || counter == 0 || strconv.FormatUint(counter, 10) != r.Counter || revErr != nil || strconv.FormatUint(revision, 10) != r.GroupRevision || r.Kind != "message-reaction" || r.Version != 1 || !ClearHex(r.Operation, 16) || !ClearHex(r.Original, 32) || r.MessageID == "" || len(r.MessageID) > 200 || !ClearDevice(r.Actor) || !ClearDevice(r.Recipient) || r.Actor == r.Recipient || !ClearHex(r.Pairing, 32) || !ValidReactionEmoji(r.Emoji) {
		return fmt.Errorf("invalid reaction event")
	}
	if r.Scope == "direct" && revision == 0 && r.Conversation == DirectReactionConversation(r.Actor, r.Recipient) {
		return nil
	}
	if r.Scope == "group" && revision > 0 && ClearHex(r.Conversation, 16) {
		return nil
	}
	return fmt.Errorf("invalid reaction scope")
}

type ReactionActorState struct {
	Counter   string `json:"counter"`
	Operation string `json:"operation"`
	Active    bool   `json:"active"`
}

type ReactionTargetState struct {
	Original     string                        `json:"original"`
	Scope        string                        `json:"scope"`
	Peer         string                        `json:"peer"`
	Conversation string                        `json:"conversation"`
	MessageID    string                        `json:"messageId"`
	Author       string                        `json:"author"`
	Recipient    string                        `json:"recipient,omitempty"`
	Group        *Group                        `json:"group,omitempty"`
	Values       map[string]ReactionActorState `json:"values"`
}

type ReactionOutbox struct {
	Request ReactionRequest `json:"request"`
	State   string          `json:"state"`
	Result  string          `json:"result,omitempty"`
}

type SharedReactionState struct {
	Version int                            `json:"version"`
	Targets map[string]ReactionTargetState `json:"targets"`
	Outbox  map[string]ReactionOutbox      `json:"outbox"`
}

type ReactionView struct {
	Emoji       string `json:"emoji"`
	Count       int    `json:"count"`
	ReactedByMe bool   `json:"reactedByMe"`
}

type ReactionSave struct {
	PeerID    string `json:"peerId"`
	MessageID string `json:"messageId"`
	Emoji     string `json:"emoji"`
	Active    bool   `json:"active"`
}

type ReactionRepository interface {
	ReactionEvidence(string, string) (ReactionTargetState, string, error)
	QueueSharedReaction(string, ReactionTargetState, ReactionSave, map[string]ClearContext, uint64) error
	CheckSharedReaction(ReactionRequest) error
	ReactionPeerForOriginal(string) (string, bool)
	PendingSharedReactions() []ReactionRequest
	MarkSharedReaction(ReactionRequest, string) (bool, error)
	ReceiveSharedReaction(ClearContext, ReactionRequest) (string, error)
	ReactionViews(string, string) []ReactionView
}

func CopySharedReactions(s *SharedReactionState) *SharedReactionState {
	c := &SharedReactionState{Version: 1, Targets: map[string]ReactionTargetState{}, Outbox: map[string]ReactionOutbox{}}
	if s == nil {
		return c
	}
	c.Version = s.Version
	for key, target := range s.Targets {
		target.Group = CopyGroupPointer(target.Group)
		values := map[string]ReactionActorState{}
		for actor, value := range target.Values {
			values[actor] = value
		}
		target.Values = values
		c.Targets[key] = target
	}
	for key, value := range s.Outbox {
		c.Outbox[key] = value
	}
	return c
}

func CopyGroupPointer(group *Group) *Group {
	if group == nil {
		return nil
	}
	copy := CopyGroup(*group)
	return &copy
}

func ReactionValueKey(actor, emoji string) string { return strings.ToLower(actor) + ":" + emoji }

func DirectReactionConversation(a, b string) string {
	ids := []string{a, b}
	sort.Strings(ids)
	return "direct:" + ids[0] + ":" + ids[1]
}

type ReactionReply struct {
	Request ReactionRequest `json:"request"`
	Result  string          `json:"result"`
}
