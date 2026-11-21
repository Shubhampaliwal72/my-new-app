package protocol

import (
	"bytes"
	"encoding/binary"
	"testing"
)

func TestTransferFramesRejectUnknownFieldsTrailingJSONAndOversize(t *testing.T) {
	var oversized bytes.Buffer
	var size [4]byte
	binary.BigEndian.PutUint32(size[:], TransferHeaderLimit+1)
	oversized.Write(size[:])
	if _, err := ReadTransferFrame(&oversized); err == nil {
		t.Fatal("oversized frame accepted")
	}
	for _, data := range []string{`{"kind":"STATUS","id":"0123456789abcdef","unknown":true}`, `{"kind":"STATUS","id":"0123456789abcdef"}{}`} {
		var framed bytes.Buffer
		binary.BigEndian.PutUint32(size[:], uint32(len(data)))
		framed.Write(size[:])
		framed.WriteString(data)
		if _, err := ReadTransferFrame(&framed); err == nil {
			t.Fatalf("invalid frame accepted: %s", data)
		}
	}
}

func TestTransferChunksUseExactBoundedLength(t *testing.T) {
	if _, err := ReadTransferChunk(bytes.NewReader([]byte("abc")), 4); err == nil {
		t.Fatal("truncated chunk accepted")
	}
	if _, err := ReadTransferChunk(bytes.NewReader(nil), 0); err == nil {
		t.Fatal("zero length chunk accepted")
	}
	if err := WriteTransferChunk(&bytes.Buffer{}, nil); err == nil {
		t.Fatal("empty chunk accepted")
	}
	chunk := []byte("bounded")
	var data bytes.Buffer
	if err := WriteTransferChunk(&data, chunk); err != nil {
		t.Fatal(err)
	}
	got, err := ReadTransferChunk(&data, len(chunk))
	if err != nil || !bytes.Equal(got, chunk) {
		t.Fatalf("chunk mismatch: %q %v", got, err)
	}
}
