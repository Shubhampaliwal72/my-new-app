package storage

import (
	"crypto/rand"
	"encoding/hex"
	"github.com/yourname/messenger-backend/internal/domain"
	"os"
	"path/filepath"
)

func New(dataDir string, options Options) *Store {
	_ = os.MkdirAll(dataDir, 0755)
	dataFile := filepath.Join(dataDir, "messengerdb.json")

	hostname, _ := os.Hostname()
	if hostname == "" {
		hostname = "DESKTOP-LAN"
	}

	randBytes := make([]byte, 8)
	_, _ = rand.Read(randBytes)
	instID := hex.EncodeToString(randBytes)

	s := &Store{State: domain.State{PeerRegistry: domain.PeerRegistry{Peers: make(map[string]*domain.Peer)}, Messages: make(map[string][]*domain.MessagePayload), InstanceID: instID, SeqNums: make(map[string]uint64), Profile: domain.Profile{DisplayName: hostname, Hostname: hostname, IPAddress: "127.0.0.1", TCPPort: options.InitialTCPPort, AutoDetectedIP: "127.0.0.1", ManualIPOverride: ""}}, DataFile: dataFile, WSHub: options.Publisher, Diagnostics: options.Observer, Options: options}
	s.LoadFromDisk()
	s.PersistenceWriter = newDBPersistenceWriter(dataFile, s)
	return s
}
