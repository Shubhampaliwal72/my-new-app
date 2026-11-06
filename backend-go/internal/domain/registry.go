package domain

import "sync"

// PeerRegistry has its own lock. No caller holds it during socket or disk work.
type PeerRegistry struct {
	StrictIdentity bool             `json:"-"`
	PeerMu         sync.RWMutex     `json:"-"`
	Peers          map[string]*Peer `json:"-"`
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
	copy.Aliases = append([]string(nil), peer.Aliases...)
	if previous != nil {
		if copy.Hostname == "" {
			copy.Hostname = previous.Hostname
		}
		if copy.DisplayName == "" || copy.NameIsFallback && !previous.NameIsFallback && previous.DisplayName != "" {
			copy.DisplayName = previous.DisplayName
			copy.NameIsFallback = previous.NameIsFallback
		}
	}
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
			copy.Aliases = append([]string(nil), p.Aliases...)
			result[id] = &copy
		}
	}
	return result
}
func (r *PeerRegistry) Lookup(target string) (*Peer, bool) {
	peers := r.Visible()
	for _, p := range peers {
		if p.ID == target || containsAlias(p.Aliases, target) {
			return p, true
		}
	}
	if r.StrictIdentity {
		return nil, false
	}
	for _, p := range peers {
		if p.IPAddress == target || p.DisplayName == target {
			return p, true
		}
	}
	return nil, false
}
