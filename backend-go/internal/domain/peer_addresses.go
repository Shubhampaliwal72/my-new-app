package domain

import (
	"sort"
	"strconv"
	"strings"
)

func containsAlias(aliases []string, id string) bool {
	for _, alias := range aliases {
		if alias == id {
			return true
		}
	}
	return false
}

// Visible folds a retired address into the only live address with the same
// discovered hostname and listening port. Two live devices or distinct ports
// remain separate. Display names alone never establish device identity.
// Raw records remain in Snapshot for persistence and historical conversations.
func (r *PeerRegistry) Visible() []*Peer {
	raw := r.Snapshot()
	if r.StrictIdentity {
		result := make([]*Peer, 0, len(raw))
		for _, peer := range raw {
			peer.Aliases = nil
			peer.SecurityProtocol = 3
			result = append(result, peer)
		}
		sort.Slice(result, func(i, j int) bool { return result[i].ID < result[j].ID })
		return result
	}
	// Repair older TCP records that lost hostname but still use the discovered
	// hostname as their display name. Equal friendly names alone are insufficient.
	for _, peer := range raw {
		if peer.Hostname != "" || peer.DisplayName == "" {
			continue
		}
		var hostname string
		for _, known := range raw {
			if known.TCPPort == peer.TCPPort && known.Hostname != "" && strings.EqualFold(strings.TrimSpace(known.Hostname), strings.TrimSpace(peer.DisplayName)) {
				hostname = known.Hostname
			}
		}
		peer.Hostname = hostname
	}
	groups := make(map[string][]*Peer)
	for _, peer := range raw {
		key := peer.ID
		if host := strings.ToLower(strings.TrimSpace(peer.Hostname)); host != "" {
			key = host + "\x00" + strconv.Itoa(peer.TCPPort)
		}
		groups[key] = append(groups[key], peer)
	}
	result := make([]*Peer, 0, len(raw))
	for _, group := range groups {
		sort.Slice(group, func(i, j int) bool {
			if IsOnline(group[i].Status) != IsOnline(group[j].Status) {
				return IsOnline(group[i].Status)
			}
			if group[i].LastSeenEpochMs != group[j].LastSeenEpochMs {
				return group[i].LastSeenEpochMs > group[j].LastSeenEpochMs
			}
			return group[i].ID < group[j].ID
		})
		live := 0
		for _, p := range group {
			if IsOnline(p.Status) {
				live++
			}
		}
		if len(group) == 1 || live > 1 {
			result = append(result, group...)
			continue
		}
		chosen := group[0]
		for _, old := range group[1:] {
			if old.ID != chosen.ID && !containsAlias(chosen.Aliases, old.ID) {
				chosen.Aliases = append(chosen.Aliases, old.ID)
			}
		}
		sort.Strings(chosen.Aliases)
		result = append(result, chosen)
	}
	sort.Slice(result, func(i, j int) bool { return result[i].ID < result[j].ID })
	return result
}
