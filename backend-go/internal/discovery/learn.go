package discovery

import (
	"context"
	"fmt"
	"github.com/yourname/messenger-backend/internal/domain"
	"net"
	"strconv"
	"time"
)

func (t *LearnFromTCP) RegisterTCPPeer(ip, name string) string {
	return t.LearnTCP(ip, domain.MessagePayload{From: name, TCPPort: t.Cfg.TCPPort})
}
func (t *LearnFromTCP) LearnTCP(ip string, m domain.MessagePayload) string {
	if m.AuthenticatedConversation != "" {
		return m.AuthenticatedConversation
	}
	port := m.TCPPort
	if port <= 0 {
		_, p, err := net.SplitHostPort(m.SenderPeerID)
		if err == nil {
			port, _ = strconv.Atoi(p)
		}
	}
	if port <= 0 || port > 65535 || ip == "" || t.Store.IsSelfPeer(ip, port) {
		return ""
	}
	id := net.JoinHostPort(ip, strconv.Itoa(port))
	name := m.DisplayName
	if name == "" {
		name = m.From
	}
	nameIsFallback := name == ""
	if name == "" {
		name = fmt.Sprintf("Peer (%s)", ip)
	}
	t.Store.View().PeerRegistry.Put(&domain.Peer{ID: id, IPAddress: ip, TCPPort: port, DisplayName: name, NameIsFallback: nameIsFallback, Status: "ONLINE", LastSeenEpochMs: time.Now().UnixMilli()})
	return id
}
func (t *LearnFromTCP) Discover(ctx context.Context, r Request) *domain.Peer {
	id := t.RegisterTCPPeer(r.RemoteIP, r.DisplayName)
	if id == "" {
		return nil
	}
	return &domain.Peer{ID: id}
}
func (u *Manager) LearnTCP(ip string, m domain.MessagePayload) string {
	before, existed := u.Store.View().PeerRegistry.Lookup(net.JoinHostPort(ip, strconv.Itoa(m.TCPPort)))
	learner := &LearnFromTCP{Cfg: u.Cfg, Store: u.Store}
	id := learner.LearnTCP(ip, m)
	if id == "" {
		return ""
	}
	u.Publisher.BroadcastTopic("/topic/peers", u.Store.GetAllPeers())
	if !existed || !domain.IsOnline(before.Status) {
		u.SendDirectPresence(ip, "HELLO")
	}
	return id
}
