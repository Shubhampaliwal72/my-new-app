package main

import (
	"bufio"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"io"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"time"

	"github.com/yourname/messenger-backend/internal/security"
	"github.com/yourname/messenger-backend/internal/transport"
)

// The same reader owns startup and subsequent parent-EOF monitoring.
func readIdentity(input io.Reader) (*security.Identity, *bufio.Reader, error) {
	reader := bufio.NewReaderSize(input, 4096)
	line, err := reader.ReadSlice('\n')
	if err != nil {
		return nil, reader, fmt.Errorf("protected identity startup frame required")
	}
	var frame struct {
		Version int    `json:"version"`
		Seed    string `json:"seed"`
	}
	if json.Unmarshal(line, &frame) != nil || frame.Version != 1 {
		return nil, reader, fmt.Errorf("invalid identity startup frame")
	}
	seed, err := base64.StdEncoding.DecodeString(frame.Seed)
	frame.Seed = ""
	for i := range line {
		line[i] = 0
	}
	if err != nil {
		return nil, reader, fmt.Errorf("invalid protected identity")
	}
	identity, err := security.NewIdentity(seed)
	for i := range seed {
		seed[i] = 0
	}
	return identity, reader, err
}
func (e *engine) secure(identity *security.Identity) error {
	m, err := security.New(identity, e.cfg.DataDir, e.store.GetSelfPeer, e.store.GetAllPeers)
	if err != nil {
		return err
	}
	if err := e.store.SetClearOwner(identity.ID); err != nil {
		m.Close()
		return err
	}
	m.ClearHandler = e.store.ReceiveClear
	e.security = m
	e.store.PeerRegistry.StrictIdentity = true
	e.store.ProfileMu.Lock()
	e.store.Profile.DeviceID = identity.ID
	e.store.ProfileMu.Unlock()
	m.OnVerified = func(contact security.Contact) {
		host, port, _ := net.SplitHostPort(contact.Address)
		n, _ := strconv.Atoi(port)
		e.store.View().PeerRegistry.Put(&domain.Peer{SecurityProtocol: 3, ID: contact.Conversation, DeviceID: contact.DeviceID, DisplayName: contact.Name, IPAddress: host, TCPPort: n, Status: "ONLINE", LastSeenEpochMs: time.Now().UnixMilli()})
		e.bus.BroadcastTopic("/topic/peers", e.store.GetAllPeers())
		e.store.NotifySave()
	}
	e.discovery.Prober = transport.Prober{Security: m}
	e.discovery.SecurityHints = m
	return nil
}

// Separate trust state never rewrites history during activation.
func backupBeforeSecurity(directory string) error {
	data, err := os.ReadFile(filepath.Join(directory, "messengerdb.json"))
	if os.IsNotExist(err) {
		return nil
	}
	if err != nil {
		return err
	}
	filename := filepath.Join(directory, "messengerdb.json.before-security-v1.bak")
	if _, err := os.Stat(filename); err == nil {
		return nil
	} else if !os.IsNotExist(err) {
		return err
	}
	file, err := os.CreateTemp(directory, ".security-backup-*")
	if err != nil {
		return err
	}
	defer os.Remove(file.Name())
	if err = file.Chmod(0600); err == nil {
		_, err = file.Write(data)
	}
	if err == nil {
		err = file.Sync()
	}
	closeErr := file.Close()
	if err == nil {
		err = closeErr
	}
	if err == nil {
		err = os.Rename(file.Name(), filename)
	}
	return err
}
