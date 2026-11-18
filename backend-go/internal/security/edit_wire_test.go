package security

import (
	"encoding/binary"
	"encoding/json"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strings"
	"testing"
	"time"
)

func editWireFixture() domain.EditRequest {
	r := domain.EditRequest{Kind: "author-edit", Version: 1, Operation: strings.Repeat("a", 32), Sender: "device-v1-" + strings.Repeat("b", 64), Recipient: "device-v1-" + strings.Repeat("c", 64), Pairing: strings.Repeat("d", 64), Original: strings.Repeat("e", 64), Revision: "9007199254740993", Body: "new text"}
	r.Hash = domain.EditHash(r.Original, r.Revision, r.Body)
	return r
}
func TestEditStrictFrameRejectsAmbiguousPayloads(t *testing.T) {
	r := editWireFixture()
	raw, _ := json.Marshal(r)
	bad := [][]byte{[]byte("null"), append(append([]byte{}, raw...), []byte(" {}")...), []byte(strings.Replace(string(raw), `"version":1`, `"Version":1`, 1)), []byte(strings.Replace(string(raw), `"version":1`, `"version":1,"version":1`, 1)), []byte(strings.Replace(string(raw), `"version":1`, `"version":null`, 1)), []byte(strings.Replace(string(raw), `"version":1`, `"version":"1"`, 1)), []byte(strings.Replace(string(raw), `"body":"new text"`, `"body":"`+string([]byte{255})+`"`, 1))}
	for _, value := range bad {
		var req domain.EditRequest
		if strictEditJSON(value, &req) == nil {
			t.Fatalf("ambiguous payload admitted %q", value)
		}
	}
	for _, revision := range []string{"01", "0", "-1", "1.0", "18446744073709551616"} {
		req := r
		req.Revision = revision
		req.Hash = domain.EditHash(req.Original, revision, req.Body)
		if req.Validate() == nil {
			t.Fatal("invalid revision admitted", revision)
		}
	}
	var decoded domain.EditRequest
	if strictEditJSON(raw, &decoded) != nil || decoded != r || decoded.Validate() != nil {
		t.Fatal("valid strict payload refused")
	}
}
func TestEditMaximumEscapedTextAndBoundedLength(t *testing.T) {
	r := editWireFixture()
	r.Body = strings.Repeat("\x01", 19999) + "x"
	r.Hash = domain.EditHash(r.Original, r.Revision, r.Body)
	a, b := net.Pipe()
	defer a.Close()
	defer b.Close()
	_ = a.SetDeadline(time.Now().Add(time.Second))
	_ = b.SetDeadline(time.Now().Add(time.Second))
	done := make(chan error, 1)
	go func() { done <- writeEdit(a, domain.EditReply{Request: r, Result: "applied"}) }()
	var reply domain.EditReply
	if err := readEdit(b, &reply); err != nil || reply.Request != r {
		t.Fatal(err)
	}
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	a2, b2 := net.Pipe()
	defer a2.Close()
	defer b2.Close()
	go func() {
		var header [4]byte
		binary.BigEndian.PutUint32(header[:], domain.EditFrameLimit+1)
		_, _ = a2.Write(header[:])
	}()
	if readEdit(b2, &reply) == nil {
		t.Fatal("oversized allocation admitted")
	}
}
