package domain

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"strconv"
	"strings"
	"unicode/utf8"
)

const EditFrameLimit = 256 * 1024
const EditJobLimit = 64

type EditOrigin struct {
	Version int    `json:"version"`
	Nonce   string `json:"nonce"`
}

// EditOriginal is local verified provenance, never accepted from a LAN frame.
type EditOriginal struct {
	Scope         string `json:"scope"`
	ID            string `json:"id"`
	Nonce         string `json:"nonce"`
	Author        string `json:"author"`
	Recipient     string `json:"recipient,omitempty"`
	Group         *Group `json:"-"`
	GroupEvidence string `json:"groupEvidence,omitempty"`
	Body          string `json:"body"`
	Timestamp     int64  `json:"timestamp"`
	Reply         string `json:"reply,omitempty"`
}
type EditTarget struct {
	Peer    string `json:"peer"`
	Pairing string `json:"pairing"`
	State   string `json:"state"`
	Result  string `json:"result,omitempty"`
}
type SharedEditRecord struct {
	Original      *EditOriginal         `json:"original,omitempty"`
	Peer          string                `json:"peer"`
	Revision      string                `json:"revision"`
	Operation     string                `json:"operation,omitempty"`
	Hash          string                `json:"hash,omitempty"`
	Body          string                `json:"body,omitempty"`
	EditedAt      int64                 `json:"editedAt,omitempty"`
	GroupRevision uint64                `json:"groupRevision,omitempty"`
	Targets       map[string]EditTarget `json:"targets,omitempty"`
	Invalidated   bool                  `json:"invalidated,omitempty"`
}
type SharedEditState struct {
	Version int                         `json:"version"`
	Records map[string]SharedEditRecord `json:"records"`
	Groups  map[string]Group            `json:"groups"`
}
type SharedEditView struct {
	Original  string `json:"original"`
	Eligible  bool   `json:"eligible"`
	Revision  string `json:"revision"`
	Body      string `json:"body,omitempty"`
	EditedAt  int64  `json:"editedAt"`
	Confirmed int    `json:"confirmed"`
	Intended  int    `json:"intended"`
	Excluded  int    `json:"excluded"`
	State     string `json:"state"`
}
type SharedEditSave struct {
	PeerID           string `json:"peerId"`
	MessageID        string `json:"messageId"`
	Body             string `json:"body"`
	ExpectedRevision string `json:"expectedAuthorRevision"`
}
type EditRequest struct {
	Kind          string `json:"kind"`
	Version       int    `json:"version"`
	Operation     string `json:"operation"`
	Sender        string `json:"sender"`
	Recipient     string `json:"recipient"`
	Pairing       string `json:"pairing"`
	Original      string `json:"original"`
	Revision      string `json:"revision"`
	Hash          string `json:"hash"`
	Body          string `json:"body"`
	GroupRevision uint64 `json:"groupRevision"`
}
type EditReply struct {
	Request EditRequest `json:"request"`
	Result  string      `json:"result"`
}
type SharedEditRepository interface {
	CheckSharedEdit(EditRequest) error
	QueueSharedEdit(ClearContext, SharedEditSave, map[string]ClearContext) error
	ReceiveSharedEdit(ClearContext, EditRequest) (EditReply, error)
	PendingSharedEdits() []EditRequest
	MarkSharedEditResult(EditRequest, string) (bool, error)
	SharedOriginal(string, string) (*EditOriginal, error)
	SharedEditEvidence(string) (*EditOriginal, Group, bool)
}

func NewEditOrigin() (*EditOrigin, error) {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		return nil, err
	}
	return &EditOrigin{1, hex.EncodeToString(b)}, nil
}
func ValidEditOrigin(o *EditOrigin) bool { return o != nil && o.Version == 1 && ClearHex(o.Nonce, 16) }
func EditFingerprint(o EditOriginal) string {
	raw, _ := json.Marshal(struct {
		Version  int
		Original EditOriginal
	}{1, o})
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
func EditHash(original, revision, body string) string {
	raw, _ := json.Marshal([]string{"lymora-edit-1", original, revision, body})
	sum := sha256.Sum256(raw)
	return hex.EncodeToString(sum[:])
}
func EditRevision(value string) (uint64, error) {
	n, e := strconv.ParseUint(value, 10, 64)
	if e != nil || strconv.FormatUint(n, 10) != value {
		return 0, fmt.Errorf("invalid author revision")
	}
	return n, nil
}
func ValidEditText(body string) bool {
	return strings.TrimSpace(body) != "" && utf8.ValidString(body) && utf8.RuneCountInString(body) <= 20000
}
func (r EditRequest) Validate() error {
	n, e := EditRevision(r.Revision)
	if e != nil || n == 0 || r.Kind != "author-edit" || r.Version != 1 || !ClearHex(r.Operation, 16) || !ClearDevice(r.Sender) || !ClearDevice(r.Recipient) || r.Sender == r.Recipient || !ClearHex(r.Pairing, 32) || !ClearHex(r.Original, 32) || r.Hash != EditHash(r.Original, r.Revision, r.Body) || !ValidEditText(r.Body) {
		return fmt.Errorf("invalid author edit")
	}
	return nil
}
func CopyEditOriginal(o *EditOriginal) *EditOriginal {
	if o == nil {
		return nil
	}
	c := *o
	if o.Group != nil {
		g := CopyGroup(*o.Group)
		c.Group = &g
	}
	return &c
}
func CopySharedEdits(s *SharedEditState) *SharedEditState {
	c := &SharedEditState{Version: 1, Records: map[string]SharedEditRecord{}, Groups: map[string]Group{}}
	if s == nil {
		return c
	}
	c.Version = s.Version
	for key, g := range s.Groups {
		c.Groups[key] = CopyGroup(g)
	}
	for key, r := range s.Records {
		r.Original = CopyEditOriginal(r.Original)
		targets := map[string]EditTarget{}
		for id, t := range r.Targets {
			targets[id] = t
		}
		r.Targets = targets
		c.Records[key] = r
	}
	return c
}
