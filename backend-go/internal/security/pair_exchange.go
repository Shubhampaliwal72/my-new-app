package security

import (
	"crypto/ed25519"
	"encoding/base64"
	"fmt"
	"net"
	"time"
)

func (m *Manager) runPair(conn net.Conn, key ed25519.PublicKey, remote hello, code, target string) {
	host, _, _ := net.SplitHostPort(conn.RemoteAddr().String())
	s := &Session{ID: code, DeviceID: DeviceID(key), Name: remote.Name, Address: net.JoinHostPort(host, fmt.Sprint(remote.Port)), Fingerprint: Fingerprint(key), Comparison: code, ExpiresAt: time.Now().Add(2 * time.Minute).UnixMilli(), State: "compare", link: target, decision: make(chan bool, 1), done: make(chan struct{}), conn: conn}
	s.Outgoing = target != ""
	s.PublicKey = base64.StdEncoding.EncodeToString(key)
	m.mu.Lock()
	if m.closed || len(m.sessions) >= 8 {
		m.mu.Unlock()
		return
	}
	if c, exists := m.contacts[s.DeviceID]; exists && c.Revoked {
		m.mu.Unlock()
		return
	}
	if old := m.activePairs[s.DeviceID]; old != nil {
		preferOutgoing := m.Identity.ID < s.DeviceID
		if old.Outgoing == preferOutgoing || s.Outgoing != preferOutgoing {
			m.mu.Unlock()
			return
		}
		old.State = "cancelled"
		old.cancel()
	}
	m.activePairs[s.DeviceID] = s
	m.sessions[s.ID] = s
	m.mu.Unlock()
	defer s.cancel()
	defer func() {
		m.abortPair(s)
		m.mu.Lock()
		if m.activePairs[s.DeviceID] == s {
			delete(m.activePairs, s.DeviceID)
		}
		m.mu.Unlock()
	}()
	remoteApproval := make(chan error, 1)
	go func() {
		var proof confirmation
		err := readControl(conn, &proof)
		signature, _ := base64.StdEncoding.DecodeString(proof.Signature)
		if err == nil && !ed25519.Verify(key, []byte("lymora-pair-confirm-v2\x00"+code), signature) {
			err = fmt.Errorf("invalid pairing confirmation")
		}
		remoteApproval <- err
	}()
	setState := func(state, detail string) { m.mu.Lock(); s.State = state; s.Error = detail; m.mu.Unlock() }
	timer := time.NewTimer(time.Until(time.UnixMilli(s.ExpiresAt)))
	defer timer.Stop()
	remoteConfirmed, localConfirmed := false, false
	approvalWait := remoteApproval
	for !localConfirmed {
		select {
		case <-s.decision:
			localConfirmed = true
		case err := <-approvalWait:
			if err != nil {
				setState("failed", "The request was declined, cancelled, or could not be verified.")
				return
			}
			remoteConfirmed = true
			approvalWait = nil
		case <-s.done:
			setState("cancelled", "")
			return
		case <-timer.C:
			setState("expired", "Pairing expired. Request pairing again.")
			return
		}
	}
	proof := confirmation{base64.StdEncoding.EncodeToString(ed25519.Sign(m.Identity.key, []byte("lymora-pair-confirm-v2\x00"+code)))}
	if writeControl(conn, proof) != nil {
		setState("failed", "The other device disconnected. Choose Connect to try again.")
		return
	}
	setState("waiting", "")
	if !remoteConfirmed {
		select {
		case err := <-remoteApproval:
			if err != nil {
				setState("failed", "The request was declined, cancelled, or could not be verified.")
				return
			}
		case <-s.done:
			setState("cancelled", "")
			return
		case <-timer.C:
			setState("expired", "The other PC did not accept in time. Choose Connect to try again.")
			return
		}
	}
	// Both signatures bind the full keys, nonces, role labels and protocol.
	// Save before acknowledgement; any failed exchange requires explicit re-pair.
	if err := m.finishPair(s, key); err != nil {
		setState("failed", err.Error())
		return
	}
	if writeControl(conn, map[string]string{"stored": code}) != nil {
		setState("failed", "Connection interrupted. Choose Connect to try again.")
		return
	}
	var stored map[string]string
	if readControl(conn, &stored) != nil || stored["stored"] != code {
		setState("failed", "Connection interrupted. Choose Connect to try again.")
		return
	}
	if err := m.activatePair(s); err != nil {
		setState("failed", "Could not save completed device approval; pair again.")
		return
	}
	if m.OnVerified != nil {
		if contact, ok := m.contact(s.DeviceID); ok {
			m.OnVerified(contact)
		}
	}
	setState("paired", "")
}
