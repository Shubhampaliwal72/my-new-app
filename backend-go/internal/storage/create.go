package storage

import (
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
	"path/filepath"
)

// New starts persistence only after the existing history has loaded successfully.
// On failure it returns no store: callers must not continue with empty state.
func New(dataDir string, options Options) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0755); err != nil {
		return nil, fmt.Errorf("prepare history directory: %w", err)
	}
	dataFile := filepath.Join(dataDir, "messengerdb.json")

	hostname, _ := os.Hostname()
	if hostname == "" {
		hostname = "DESKTOP-LAN"
	}

	randBytes := make([]byte, 8)
	_, _ = rand.Read(randBytes)
	instID := hex.EncodeToString(randBytes)

	s := &Store{State: domain.State{PeerRegistry: domain.PeerRegistry{Peers: make(map[string]*domain.Peer)}, Messages: make(map[string][]*domain.MessagePayload), InstanceID: instID, SeqNums: make(map[string]uint64), Profile: domain.Profile{DisplayName: hostname, Hostname: hostname, IPAddress: "127.0.0.1", TCPPort: options.InitialTCPPort, AutoDetectedIP: "127.0.0.1", ManualIPOverride: ""}}, DataFile: dataFile, WSHub: options.Publisher, Diagnostics: options.Observer, Options: options}
	if err := s.loadAttachmentPolicy(); err != nil {
		return nil, err
	}
	if err := s.LoadFromDisk(); err != nil {
		return nil, err
	}
	s.PersistenceWriter = newDBPersistenceWriter(dataFile, s)
	return s, nil
}
