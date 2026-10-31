package protocol

import (
	"bufio"
	"errors"
	"fmt"
)

// File bytes are streamed separately. Control/chat JSON is always bounded,
// including malicious peers that never terminate their frame with a newline.
const MaxFrameBytes = 1024 * 1024

func ReadFrame(reader *bufio.Reader) ([]byte, error) {
	var result []byte
	for {
		part, err := reader.ReadSlice('\n')
		if len(result)+len(part) > MaxFrameBytes {
			return nil, fmt.Errorf("LAN frame exceeds 1 MiB")
		}
		result = append(result, part...)
		if errors.Is(err, bufio.ErrBufferFull) {
			continue
		}
		return result, err
	}
}
