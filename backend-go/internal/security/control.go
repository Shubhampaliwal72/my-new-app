package security

import (
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
)

func writeControl(w io.Writer, value interface{}) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if len(data) > 16384 {
		return fmt.Errorf("security control too large")
	}
	var prefix [4]byte
	binary.BigEndian.PutUint32(prefix[:], uint32(len(data)))
	if _, err = w.Write(prefix[:]); err == nil {
		_, err = w.Write(data)
	}
	return err
}
func readControl(r io.Reader, value interface{}) error {
	var prefix [4]byte
	if _, err := io.ReadFull(r, prefix[:]); err != nil {
		return err
	}
	size := binary.BigEndian.Uint32(prefix[:])
	if size < 2 || size > 16384 {
		return fmt.Errorf("invalid security control length")
	}
	data := make([]byte, int(size))
	if _, err := io.ReadFull(r, data); err != nil {
		return err
	}
	return json.Unmarshal(data, value)
}

// This handler is mounted INSIDE existing local token/origin protection, never
// on the LAN listener. It exposes only public identity and explicit user actions.
func (m *Manager) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if r.Method == http.MethodGet {
		m.mu.Lock()
		contacts := make([]Contact, 0, len(m.contacts))
		for _, c := range m.contacts {
			contacts = append(contacts, c)
		}
		sessions := make([]map[string]interface{}, 0, len(m.sessions))
		for _, s := range m.sessions {
			sessions = append(sessions, map[string]interface{}{"id": s.ID, "deviceId": s.DeviceID, "name": s.Name, "address": s.Address, "fingerprint": s.Fingerprint, "comparison": s.Comparison, "expiresAt": s.ExpiresAt, "state": s.State, "error": s.Error, "outgoing": s.Outgoing})
		}
		m.mu.Unlock()
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"deviceId": m.Identity.ID, "fingerprint": m.Identity.Fingerprint, "contacts": contacts, "sessions": sessions, "candidates": m.Peers()})
		return
	}
	if r.Method != http.MethodPost {
		w.Header().Set("Allow", "GET, POST")
		w.WriteHeader(http.StatusMethodNotAllowed)
		return
	}
	var request struct {
		Action string `json:"action"`
		ID     string `json:"id"`
		Target string `json:"target"`
		Link   string `json:"link"`
	}
	decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
	decoder.DisallowUnknownFields()
	if decoder.Decode(&request) != nil {
		http.Error(w, `{"error":"Invalid security action"}`, http.StatusBadRequest)
		return
	}
	var err error
	switch request.Action {
	case "connect":
		err = m.StartConnect(request.Target)
	case "pair":
		err = m.StartPair(request.Target)
	case "confirm", "accept":
		err = m.Confirm(request.ID, request.Link)
	case "cancel":
		err = m.Cancel(request.ID)
	case "block-request":
		err = m.BlockRequest(request.ID)
	case "revoke":
		err = m.Revoke(request.ID)
	case "unblock":
		err = m.Unblock(request.ID)
	case "forget":
		err = m.Forget(request.ID)
	default:
		err = fmt.Errorf("unknown security action")
	}
	if err != nil {
		w.WriteHeader(http.StatusBadRequest)
		_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}
