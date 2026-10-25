package integration

import (
	"github.com/yourname/messenger-backend/internal/domain"
	"time"
)

type memoryRepository struct {
	domain.State
	saves int
	hops  []domain.HopTimings
}

func (r *memoryRepository) View() *domain.State { return &r.State }
func (r *memoryRepository) GetSelfPeer() *domain.Peer {
	return &domain.Peer{ID: "self", IPAddress: "192.0.2.1", TCPPort: 8889, DisplayName: r.Profile.DisplayName}
}
func (r *memoryRepository) GetActiveIP() string { return r.Profile.IPAddress }
func (r *memoryRepository) IsSelfPeer(ip string, port int) bool {
	return ip == r.Profile.IPAddress && port == r.Profile.TCPPort
}
func (r *memoryRepository) UpsertPeer(p *domain.Peer) bool {
	_, exists := r.Peers[p.ID]
	r.Peers[p.ID] = p
	return !exists
}
func (r *memoryRepository) GetAllPeers() []*domain.Peer {
	var peers []*domain.Peer
	for _, p := range r.Peers {
		peers = append(peers, p)
	}
	return peers
}
func (r *memoryRepository) GetOnlinePeers() []*domain.Peer {
	var peers []*domain.Peer
	for _, p := range r.Peers {
		if domain.IsOnline(p.Status) {
			peers = append(peers, p)
		}
	}
	return peers
}
func (r *memoryRepository) PruneStalePeers(time.Duration) {}
func (r *memoryRepository) AddMessage(peer string, m *domain.MessagePayload) {
	r.Messages[peer] = append(r.Messages[peer], m)
}
func (r *memoryRepository) UpdateMessage(*domain.MessagePayload)             {}
func (r *memoryRepository) RecordHopTiming(h domain.HopTimings)              { r.hops = append(r.hops, h) }
func (r *memoryRepository) GetMessages(peer string) []*domain.MessagePayload { return r.Messages[peer] }
func (r *memoryRepository) MarkRead(string)                                  {}
func (r *memoryRepository) ClearMessages(peer string)                        { delete(r.Messages, peer) }
func (r *memoryRepository) SetPeerOffline(peer string) {
	if p := r.Peers[peer]; p != nil {
		p.Status = domain.Offline
	}
}
func (r *memoryRepository) SaveToDisk()              { r.saves++ }
func (r *memoryRepository) UpdateActiveIP(ip string) { r.Profile.IPAddress = ip }
func (r *memoryRepository) GetLastHop() *domain.HopTimings {
	if len(r.hops) == 0 {
		return nil
	}
	return &r.hops[len(r.hops)-1]
}
func (r *memoryRepository) GetRecentHops() []domain.HopTimings { return r.hops }

func (r *memoryRepository) InsertMemory(peer string, m *domain.MessagePayload) bool {
	for _, list := range r.Messages {
		for _, old := range list {
			if old.ID == m.ID {
				return false
			}
		}
	}
	copy := *m
	r.AddMessage(peer, &copy)
	return true
}
func (r *memoryRepository) PublishStored(*domain.MessagePayload) {}
