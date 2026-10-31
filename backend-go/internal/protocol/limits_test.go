package protocol

import (
	"bufio"
	"bytes"
	"testing"
)

func TestReadFrameBoundsAndPreservesStream(t *testing.T) {
	reader := bufio.NewReaderSize(bytes.NewBufferString("first\nsecond\n"), 16)
	for _, want := range []string{"first\n", "second\n"} {
		got, err := ReadFrame(reader)
		if err != nil || string(got) != want {
			t.Fatalf("frame %q: %v", got, err)
		}
	}
	if _, err := ReadFrame(bufio.NewReader(bytes.NewReader(bytes.Repeat([]byte{'x'}, MaxFrameBytes+1)))); err == nil {
		t.Fatal("unterminated oversized frame accepted")
	}
}
