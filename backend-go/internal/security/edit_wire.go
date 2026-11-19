package security

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net"
)

func writeEdit(conn net.Conn, v interface{}) error {
	return writeAction(conn, v, domain.EditFrameLimit)
}
func writeAction(conn net.Conn, v interface{}, limit int) error {
	raw, e := json.Marshal(v)
	if e != nil {
		return e
	}
	if len(raw) == 0 || len(raw) > limit {
		return fmt.Errorf("edit frame too large")
	}
	frame := make([]byte, len(raw)+4)
	binary.BigEndian.PutUint32(frame, uint32(len(raw)))
	copy(frame[4:], raw)
	for len(frame) > 0 {
		n, e := conn.Write(frame)
		if e != nil {
			return e
		}
		if n == 0 {
			return io.ErrShortWrite
		}
		frame = frame[n:]
	}
	return nil
}
func readEdit(conn net.Conn, v interface{}) error {
	return readAction(conn, v, domain.EditFrameLimit)
}
func readAction(conn net.Conn, v interface{}, limit int) error {
	var header [4]byte
	if _, e := io.ReadFull(conn, header[:]); e != nil {
		return e
	}
	n := binary.BigEndian.Uint32(header[:])
	if n == 0 || uint64(n) > uint64(limit) {
		return fmt.Errorf("invalid edit frame length")
	}
	raw := make([]byte, n)
	if _, e := io.ReadFull(conn, raw); e != nil {
		return e
	}
	return strictEditJSON(raw, v)
}
func strictEditJSON(raw []byte, v interface{}) error { return domain.DecodeEditJSON(raw, v) }
