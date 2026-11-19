package domain

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
)

const DeleteFrameLimit = 16 * 1024
const DeleteJobLimit = 64

// DeleteOriginal is reconstructed locally from authenticated message admission.
// Text keeps the exact M02 fingerprint. Version 2 is attachment-only.
type DeleteOriginal struct {
	Original   EditOriginal   `json:"original"`
	Attachment FileAttachment `json:"attachment"`
}

func DeleteFingerprint(o DeleteOriginal) string {
	raw, _ := json.Marshal(struct {
		Version  int
		Original DeleteOriginal
	}{2, o})
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}

type DeleteProof struct {
	Scope         string `json:"scope"`
	ID            string `json:"id"`
	Nonce         string `json:"nonce"`
	Author        string `json:"author"`
	Recipient     string `json:"recipient,omitempty"`
	GroupEvidence string `json:"groupEvidence,omitempty"`
	Group         *Group `json:"-"`
}

func OriginalDeleteProof(o EditOriginal) DeleteProof {
	return DeleteProof{Scope: o.Scope, ID: o.ID, Nonce: o.Nonce, Author: o.Author, Recipient: o.Recipient, GroupEvidence: o.GroupEvidence, Group: o.Group}
}
func (p DeleteProof) ScopeOriginal() *EditOriginal {
	return &EditOriginal{Scope: p.Scope, ID: p.ID, Nonce: p.Nonce, Author: p.Author, Recipient: p.Recipient, GroupEvidence: p.GroupEvidence, Group: p.Group}
}

type DeleteAttempt struct {
	ID            string                `json:"id"`
	GroupRevision uint64                `json:"groupRevision"`
	Targets       map[string]EditTarget `json:"targets"`
}
type DeleteRecord struct {
	Proof     DeleteProof     `json:"proof"`
	Peer      string          `json:"peer"`
	Operation string          `json:"operation"`
	DeletedAt int64           `json:"deletedAt"`
	Attempts  []DeleteAttempt `json:"attempts"`
}
type SharedDeleteState struct {
	Version int                     `json:"version"`
	Records map[string]DeleteRecord `json:"records"`
}
type DeleteRequest struct {
	Kind          string `json:"kind"`
	Version       int    `json:"version"`
	Operation     string `json:"operation"`
	Attempt       string `json:"attempt"`
	Sender        string `json:"sender"`
	Recipient     string `json:"recipient"`
	Pairing       string `json:"pairing"`
	Original      string `json:"original"`
	Scope         string `json:"scope"`
	Conversation  string `json:"conversation"`
	GroupRevision string `json:"groupRevision"`
}
type DeleteReply struct {
	Request DeleteRequest `json:"request"`
	Result  string        `json:"result"`
}

func (r DeleteRequest) Validate() error {
	n, e := EditRevision(r.GroupRevision)
	if e != nil || r.Kind != "author-delete" || r.Version != 1 || !ClearHex(r.Operation, 16) || !ClearHex(r.Attempt, 16) || !ClearHex(r.Original, 32) || !ClearHex(r.Pairing, 32) || !ClearDevice(r.Sender) || !ClearDevice(r.Recipient) || r.Sender == r.Recipient {
		return fmt.Errorf("invalid deletion request")
	}
	if r.Scope == "direct" && n == 0 && r.Conversation == "" {
		return nil
	}
	if r.Scope == "group" && n > 0 && ClearHex(r.Conversation, 16) {
		return nil
	}
	return fmt.Errorf("invalid deletion scope")
}

type DeleteSave struct {
	PeerID         string `json:"peerId"`
	MessageID      string `json:"messageId"`
	Original       string `json:"original"`
	ExpectedReview string `json:"expectedReview"`
}
type DeleteReview struct {
	Original  string `json:"original"`
	MessageID string `json:"messageId"`
	PeerID    string `json:"peerId"`
	Token     string `json:"token"`
	Preview   string `json:"preview"`
	Intended  int    `json:"intended"`
	Excluded  int    `json:"excluded"`
	Terminal  bool   `json:"terminal"`
}
type SharedDeleteView struct {
	Original  string `json:"original"`
	Eligible  bool   `json:"eligible"`
	Terminal  bool   `json:"terminal"`
	State     string `json:"state"`
	Outcome   string `json:"outcome,omitempty"`
	Confirmed int    `json:"confirmed"`
	Intended  int    `json:"intended"`
	Excluded  int    `json:"excluded"`
}
type DeleteEvidence struct {
	Proof    DeleteProof
	Original string
	Peer     string
	Preview  string
	Revision string
	Terminal bool
	Eligible bool
	Current  Group
}
type SharedDeleteRepository interface {
	SharedDeleteEvidence(string) (DeleteEvidence, bool)
	DeleteEvidence(string, string, string) (DeleteEvidence, error)
	ReviewSharedDelete(ClearContext, DeleteSave, map[string]ClearContext) (DeleteReview, error)
	QueueSharedDelete(ClearContext, DeleteSave, map[string]ClearContext) error
	ReceiveSharedDelete(ClearContext, DeleteRequest) (DeleteReply, error)
	PendingSharedDeletes() []DeleteRequest
	CheckSharedDelete(DeleteRequest) error
	MarkSharedDeleteResult(DeleteRequest, string) (bool, error)
	SharedDeletionStatuses(string) []SharedDeleteStatus
}
type SharedDeleteStatus struct {
	Original  string           `json:"original"`
	MessageID string           `json:"messageId"`
	PeerID    string           `json:"peerId"`
	View      SharedDeleteView `json:"view"`
}

func CopyDeleteOriginal(o *DeleteOriginal) *DeleteOriginal {
	if o == nil {
		return nil
	}
	c := *o
	c.Original = *CopyEditOriginal(&o.Original)
	return &c
}
func CopySharedDeletes(s *SharedDeleteState) *SharedDeleteState {
	c := &SharedDeleteState{Version: 1, Records: map[string]DeleteRecord{}}
	if s == nil {
		return c
	}
	c.Version = s.Version
	for key, r := range s.Records {
		if r.Proof.Group != nil {
			g := CopyGroup(*r.Proof.Group)
			r.Proof.Group = &g
		}
		list := make([]DeleteAttempt, len(r.Attempts))
		for i, a := range r.Attempts {
			a.Targets = copyEditTargets(a.Targets)
			list[i] = a
		}
		r.Attempts = list
		c.Records[key] = r
	}
	return c
}
func copyEditTargets(targets map[string]EditTarget) map[string]EditTarget {
	c := map[string]EditTarget{}
	for k, v := range targets {
		c[k] = v
	}
	return c
}
