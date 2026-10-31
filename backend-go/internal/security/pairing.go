package security

import (
	"crypto/ed25519"
	"crypto/sha256"
	"crypto/tls"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net"
	"sync"
	"time"
)

type Session struct {
	ID          string `json:"id"`
	DeviceID    string `json:"deviceId"`
	Name        string `json:"name"`
	Address     string `json:"address"`
	Fingerprint string `json:"fingerprint"`
	Comparison  string `json:"comparison"`
	ExpiresAt   int64  `json:"expiresAt"`
	State       string `json:"state"`
	Error       string `json:"error,omitempty"`
	link        string
	decision    chan bool
	done        chan struct{}
	once        sync.Once
	conn        net.Conn
}

func (s *Session) cancel() { s.once.Do(func() { close(s.done); _ = s.conn.Close() }) }

type hello struct {
	Version int    `json:"version"`
	Nonce   string `json:"nonce"`
	Name    string `json:"name"`
	Port    int    `json:"port"`
}
type confirmation struct {
	Signature string `json:"signature"`
}

func (m *Manager) hello() (hello, error) {
	nonce, err := randomID()
	self := m.Self()
	return hello{1, nonce, self.DisplayName, self.TCPPort}, err
}
func validHello(h hello) bool {
	b, err := hex.DecodeString(h.Nonce)
	return h.Version == 1 && err == nil && len(b) == 32 && h.Port > 0 && h.Port <= 65535 && len(h.Name) > 0 && len(h.Name) <= 256
}
func comparison(initiator, responder hello, first, second ed25519.PublicKey) string {
	data, _ := json.Marshal(struct {
		Domain    string
		Initiator hello
		Responder hello
		First     string
		Second    string
	}{"lymora-pair-transcript-v1", initiator, responder, base64.StdEncoding.EncodeToString(first), base64.StdEncoding.EncodeToString(second)})
	hash := sha256.Sum256(data)
	return hex.EncodeToString(hash[:])
}
func (m *Manager) reserve(ip string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	now := time.Now()
	for id, s := range m.sessions {
		if now.UnixMilli() > s.ExpiresAt {
			s.cancel()
			delete(m.sessions, id)
		}
	}
	for ip, row := range m.attempts {
		if now.Sub(row.since) > time.Minute {
			delete(m.attempts, ip)
		}
	}
	if m.closed || len(m.sessions) >= 8 || len(m.attempts) >= 128 {
		return false
	}
	row := m.attempts[ip]
	if row.since.IsZero() {
		row.since = now
	}
	row.count++
	m.attempts[ip] = row
	return row.count <= 5
}
func (m *Manager) StartPair(target string) error {
	if !validAddress(target) {
		return fmt.Errorf("choose a discovered device address")
	}
	host, _, _ := net.SplitHostPort(target)
	if !m.reserve(host) {
		return fmt.Errorf("too many pairing requests; wait a minute")
	}
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return fmt.Errorf("device security stopped")
	}
	m.pairWorkers.Add(1)
	m.mu.Unlock()
	go func() {
		defer m.pairWorkers.Done()
		conn, err := m.client(target, PairProtocol, "", 5*time.Second)
		if err != nil {
			m.recordPairError(target, "The secure pairing request failed. Update both PCs and try again.")
			return
		}
		defer conn.Close()
		_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))
		local, err := m.hello()
		if err != nil {
			return
		}
		if writeControl(conn, local) != nil {
			return
		}
		var remote hello
		if readControl(conn, &remote) != nil || !validHello(remote) {
			return
		}
		key, err := certificateKey(conn.ConnectionState())
		if err != nil {
			return
		}
		m.runPair(conn, key, remote, comparison(local, remote, m.Identity.key.Public().(ed25519.PublicKey), key), target)
	}()
	return nil
}
func (m *Manager) receivePair(conn *tls.Conn, key ed25519.PublicKey) {
	host, _, _ := net.SplitHostPort(conn.RemoteAddr().String())
	if !m.reserve(host) {
		return
	}
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
	var remote hello
	if readControl(conn, &remote) != nil || !validHello(remote) {
		return
	}
	local, err := m.hello()
	if err != nil {
		return
	}
	if writeControl(conn, local) != nil {
		return
	}
	_ = conn.SetDeadline(time.Now().Add(2 * time.Minute))
	m.runPair(conn, key, remote, comparison(remote, local, key, m.Identity.key.Public().(ed25519.PublicKey)), "")
}
func (m *Manager) runPair(conn net.Conn, key ed25519.PublicKey, remote hello, code, target string) {
	host, _, _ := net.SplitHostPort(conn.RemoteAddr().String())
	s := &Session{ID: code, DeviceID: DeviceID(key), Name: remote.Name, Address: net.JoinHostPort(host, fmt.Sprint(remote.Port)), Fingerprint: Fingerprint(key), Comparison: code, ExpiresAt: time.Now().Add(2 * time.Minute).UnixMilli(), State: "compare", link: target, decision: make(chan bool, 1), done: make(chan struct{}), conn: conn}
	m.mu.Lock()
	if m.closed || len(m.sessions) >= 8 {
		m.mu.Unlock()
		return
	}
	m.sessions[s.ID] = s
	m.mu.Unlock()
	defer s.cancel()
	remoteApproval := make(chan error, 1)
	go func() {
		var proof confirmation
		err := readControl(conn, &proof)
		signature, _ := base64.StdEncoding.DecodeString(proof.Signature)
		if err == nil && !ed25519.Verify(key, []byte("lymora-pair-confirm-v1\x00"+code), signature) {
			err = fmt.Errorf("invalid pairing confirmation")
		}
		remoteApproval <- err
	}()
	setState := func(state, detail string) { m.mu.Lock(); s.State = state; s.Error = detail; m.mu.Unlock() }
	timer := time.NewTimer(time.Until(time.UnixMilli(s.ExpiresAt)))
	defer timer.Stop()
	select {
	case <-s.decision:
	case <-s.done:
		setState("cancelled", "")
		return
	case <-timer.C:
		setState("expired", "Pairing expired. Start again on both PCs.")
		return
	}
	proof := confirmation{base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, []byte("lymora-pair-confirm-v1\x00"+code)))}
	if writeControl(conn, proof) != nil {
		setState("failed", "The other device disconnected. Pair again.")
		return
	}
	setState("waiting", "Waiting for confirmation on the other PC.")
	select {
	case err := <-remoteApproval:
		if err != nil {
			setState("failed", "Pairing was cancelled or verification failed.")
			return
		}
	case <-s.done:
		setState("cancelled", "")
		return
	case <-timer.C:
		setState("expired", "The other PC did not confirm in time.")
		return
	}
	// Both signatures bind the full keys, nonces, role labels and protocol.
	// Save before acknowledgement; any failed exchange requires explicit re-pair.
	if err := m.finishPair(s, key); err != nil {
		setState("failed", err.Error())
		return
	}
	if writeControl(conn, map[string]string{"stored": code}) != nil {
		setState("failed", "Confirmation interrupted. Pair again.")
		_ = m.Revoke(s.DeviceID)
		return
	}
	var stored map[string]string
	if readControl(conn, &stored) != nil || stored["stored"] != code {
		setState("failed", "Confirmation interrupted. Pair again.")
		_ = m.Revoke(s.DeviceID)
		return
	}
	setState("paired", "")
}
