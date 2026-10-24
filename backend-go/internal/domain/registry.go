package domain

import "sync"

// PeerRegistry has its own lock. No caller holds it during socket or disk work.
type PeerRegistry struct {
	PeerMu sync.RWMutex     `json:"-"`
	Peers  map[string]*Peer `json:"-"`
}

func (r *PeerRegistry) Put(peer *Peer) bool {
	r.PeerMu.Lock()
	defer r.PeerMu.Unlock()
	if r.Peers == nil {
		r.Peers = make(map[string]*Peer)
	}
	previous, exists := r.Peers[peer.ID]
	changed := !exists || previous == nil || !IsOnline(previous.Status)
	copy := *peer
	r.Peers[peer.ID] = &copy
	return changed
}
func (r *PeerRegistry) Snapshot() map[string]*Peer {
	r.PeerMu.RLock()
	defer r.PeerMu.RUnlock()
	result := make(map[string]*Peer, len(r.Peers))
	for id, p := range r.Peers {
		if p != nil {
			copy := *p
			result[id] = &copy
		}
	}
	return result
}
func (r *PeerRegistry) Lookup(target string) (*Peer, bool) {
	r.PeerMu.RLock()
	defer r.PeerMu.RUnlock()
	p, ok := r.Peers[target]
	if !ok {
		for _, candidate := range r.Peers {
			if candidate != nil && (candidate.ID == target || candidate.IPAddress == target || candidate.DisplayName == target) {
				p, ok = candidate, true
				break
			}
		}
	}
	if !ok || p == nil {
		return nil, false
	}
	copy := *p
	return &copy, true
}
