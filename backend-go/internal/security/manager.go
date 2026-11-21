package security

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"
	"net"
	"path/filepath"
	"strconv"
	"sync"
	"time"

	"github.com/yourname/messenger-backend/internal/domain"
)

type Manager struct {
	DeleteHandler   func(domain.ClearContext, domain.DeleteRequest) (domain.DeleteReply, error)
	ReactionHandler func(domain.ClearContext, domain.ReactionRequest) (domain.ReactionReply, error)
	PinHandler      func(domain.ClearContext, domain.PinRequest) (domain.PinReply, error)
	EditHandler     func(domain.ClearContext, domain.EditRequest) (domain.EditReply, error)
	ClearHandler    func(domain.ClearContext, domain.ClearRequest) (domain.ClearReply, error)
	FileHandler     func(net.Conn, string) error
	acceptWorkers   sync.WaitGroup
	Identity        *Identity
	Self            func() *domain.Peer
	Peers           func() []*domain.Peer
	OnVerified      func(Contact)
	mu              sync.Mutex
	path            string
	contacts        map[string]Contact
	sessions        map[string]*Session
	connections     map[*guardedConn]bool
	attempts        map[string]attempt
	hints           map[string]string
	slots           chan struct{}
	closed          bool
	raw             map[net.Conn]bool
	context         context.Context
	cancel          context.CancelFunc
	pairWorkers     sync.WaitGroup
	requests        map[string]bool
	activePairs     map[string]*Session
}
type attempt struct {
	since time.Time
	count int
}

func New(identity *Identity, directory string, self func() *domain.Peer, peers func() []*domain.Peer) (*Manager, error) {
	if identity == nil {
		return nil, fmt.Errorf("protected device identity required")
	}
	m := &Manager{Identity: identity, Self: self, Peers: peers, path: filepath.Join(directory, "trust-v1.json"), contacts: make(map[string]Contact), sessions: make(map[string]*Session), connections: make(map[*guardedConn]bool), attempts: make(map[string]attempt), hints: make(map[string]string), slots: make(chan struct{}, 32)}
	m.raw = make(map[net.Conn]bool)
	m.requests = make(map[string]bool)
	m.activePairs = make(map[string]*Session)
	m.context, m.cancel = context.WithCancel(context.Background())
	if err := m.load(); err != nil {
		m.cancel()
		return nil, err
	}
	return m, nil
}
func randomID() (string, error) {
	var value [32]byte
	_, err := rand.Read(value[:])
	return hex.EncodeToString(value[:]), err
}
func validAddress(address string) bool {
	host, port, err := net.SplitHostPort(address)
	n, _ := strconv.Atoi(port)
	return err == nil && net.ParseIP(host) != nil && n > 0 && n <= 65535
}

// Explicitly linked conversations retain their old history IDs. Cryptographic
// device IDs, not address/name aliases, authorize every future delivery.
func (m *Manager) Bind(message *domain.MessagePayload, target string) error {
	id, err := m.DeviceFor(target)
	if err != nil {
		return err
	}
	if message.TargetDeviceID != "" && message.TargetDeviceID != id {
		return domain.SecurityError{Code: "DEVICE_KEY_CHANGED", Reason: "This message belongs to the previous device key. Reconnect the device before retrying."}
	}
	message.TargetDeviceID = id
	message.DeviceID = m.Identity.ID
	message.PairingID, err = m.ApprovalToken(id)
	if err != nil {
		return err
	}
	return nil
}

// Only an explicit Retry may rebind a message, and only after the user reset
// its old saved key. Background retries continue checking the original key.
func (m *Manager) BindRetry(message *domain.MessagePayload, target string) error {
	copy := *message
	if copy.TargetDeviceID != "" {
		m.mu.Lock()
		old, exists := m.contacts[copy.TargetDeviceID]
		reset := exists && old.Revoked && old.Conversation == ""
		m.mu.Unlock()
		if reset {
			copy.TargetDeviceID = ""
		}
	}
	if err := m.Bind(&copy, target); err != nil {
		return err
	}
	message.DeviceID, message.TargetDeviceID, message.PairingID = copy.DeviceID, copy.TargetDeviceID, copy.PairingID
	return nil
}
func (m *Manager) CheckBound(message *domain.MessagePayload, target string) error {
	token, err := m.ApprovalToken(target)
	if err != nil {
		return err
	}
	if message.PairingID == "" || message.PairingID != token {
		return domain.SecurityError{Code: "PAIRING_REQUIRED", Reason: "Review device pairing, then choose Retry explicitly; this queued item will not be sent automatically."}
	}
	if message.TargetDeviceID == "" {
		return fmt.Errorf("older queued message paused; choose Retry to send it to the current device")
	}
	return m.Bind(message, target)
}
func (m *Manager) CheckIncoming(conn net.Conn, message *domain.MessagePayload) error {
	guard, ok := conn.(*guardedConn)
	if !ok || guard.owner != m || !m.Trusted(guard.device) || message.DeviceID != guard.device || message.TargetDeviceID != m.Identity.ID || message.ProtocolVersion != 3 {
		return fmt.Errorf("unverified LAN sender")
	}
	contact, _ := m.contact(guard.device)
	message.AuthenticatedDeviceID = guard.device
	message.AuthenticatedConversation = contact.Conversation
	message.EditProvenance = nil
	message.DeleteProvenance = nil
	message.WithdrawalKey = ""
	if message.GroupEnvelope != nil && message.GroupEnvelope.Message != nil {
		message.GroupEnvelope.Message.EditProvenance = nil
		message.GroupEnvelope.Message.DeleteProvenance = nil
		message.GroupEnvelope.Message.WithdrawalKey = ""
	}
	m.incomingEndpoint(conn, message.TCPPort, guard.device)
	return nil
}

func (m *Manager) Close() {
	m.mu.Lock()
	m.closed = true
	m.cancel()
	var connections []*guardedConn
	for conn := range m.connections {
		connections = append(connections, conn)
	}
	var raw []net.Conn
	for conn := range m.raw {
		raw = append(raw, conn)
	}
	for _, session := range m.sessions {
		session.cancel()
	}
	m.mu.Unlock()
	for _, conn := range connections {
		_ = conn.Close()
	}
	for _, conn := range raw {
		_ = conn.Close()
	}
	m.pairWorkers.Wait()
	m.acceptWorkers.Wait()
}
