package protocol

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"

	"github.com/yourname/messenger-backend/internal/domain"
)

const TransferHeaderLimit = 64 * 1024

type TransferFrame struct {
	Kind       string                     `json:"kind"`
	ID         string                     `json:"id"`
	Nonce      string                     `json:"nonce,omitempty"`
	Descriptor *domain.TransferDescriptor `json:"descriptor,omitempty"`
	Message    *domain.MessagePayload     `json:"message,omitempty"`
	Offset     string                     `json:"offset,omitempty"`
	Length     int                        `json:"length,omitempty"`
	SHA256     string                     `json:"sha256,omitempty"`
	Prefix     string                     `json:"prefix,omitempty"`
	Control    *domain.TransferControl    `json:"control,omitempty"`
	Error      string                     `json:"error,omitempty"`
}

func WriteTransferFrame(w io.Writer, f TransferFrame) error {
	b, err := json.Marshal(f)
	if err != nil {
		return err
	}
	if len(b) == 0 || len(b) > TransferHeaderLimit {
		return fmt.Errorf("transfer header exceeds limit")
	}
	var size [4]byte
	binary.BigEndian.PutUint32(size[:], uint32(len(b)))
	if err = writeAll(w, size[:]); err != nil {
		return err
	}
	return writeAll(w, b)
}

func ReadTransferFrame(r io.Reader) (TransferFrame, error) {
	var f TransferFrame
	var size [4]byte
	if _, err := io.ReadFull(r, size[:]); err != nil {
		return f, err
	}
	n := binary.BigEndian.Uint32(size[:])
	if n == 0 || n > TransferHeaderLimit {
		return f, fmt.Errorf("invalid transfer header size")
	}
	b := make([]byte, int(n))
	if _, err := io.ReadFull(r, b); err != nil {
		return f, err
	}
	d := json.NewDecoder(bytes.NewReader(b))
	d.DisallowUnknownFields()
	if err := d.Decode(&f); err != nil {
		return f, err
	}
	if d.Decode(new(any)) != io.EOF {
		return f, fmt.Errorf("trailing transfer header")
	}
	if f.ID == "" || len(f.ID) > 64 {
		return f, fmt.Errorf("invalid transfer frame identity")
	}
	return f, nil
}

func ReadTransferChunk(r io.Reader, size int) ([]byte, error) {
	if size < 1 || size > domain.TransferChunkSize {
		return nil, fmt.Errorf("invalid transfer chunk length")
	}
	b := make([]byte, size)
	_, err := io.ReadFull(r, b)
	return b, err
}

func WriteTransferChunk(w io.Writer, b []byte) error {
	if len(b) == 0 || len(b) > domain.TransferChunkSize {
		return fmt.Errorf("invalid transfer chunk length")
	}
	return writeAll(w, b)
}

func writeAll(w io.Writer, b []byte) error {
	for len(b) > 0 {
		n, err := w.Write(b)
		if err != nil {
			return err
		}
		if n == 0 {
			return io.ErrShortWrite
		}
		b = b[n:]
	}
	return nil
}
