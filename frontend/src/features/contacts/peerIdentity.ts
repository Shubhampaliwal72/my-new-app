import type { Peer } from '../../types/messenger';

const hostKey = (peer: Peer) => peer.hostname?.trim().toLowerCase();
const deviceKey = (peer: Peer) => peer.securityProtocol===3?peer.id:hostKey(peer) ? `${hostKey(peer)}\0${peer.tcpPort}` : peer.id;

export function peerForKey(peers: Peer[], key?: string): Peer | undefined {
  if (!key) return;
  const exact = peers.find(peer => peer.id === key);
  if (exact) return exact;
  const aliases = peers.filter(peer => peer.aliases?.includes(key));
  if (aliases.length === 1) return aliases[0];
  const matches = peers.filter(peer => peer.ipAddress === key || peer.displayName === key);
  return matches.length === 1 ? matches[0] : undefined;
}

/** The backend sends complete snapshots. Retired addresses are aliases, not rows. */
export function reconcilePeers(previous: Peer[], snapshot: Peer[]): Peer[] {
  const incoming = snapshot.map(peer => {
    const old = peerForKey(previous, peer.id);
    const copy = { ...peer, hostname: peer.hostname || old?.hostname };
    if (old && old.id === peer.id && old.lastSeenEpochMs > peer.lastSeenEpochMs) {
      copy.status = old.status;
      copy.lastSeenEpochMs = old.lastSeenEpochMs;
    }
    // Older TCP-only updates supplied the discovered hostname as displayName.
    // Infer it only from a unique actual hostname, never from equal display names.
    if (!copy.hostname) {
      const known = [...previous, ...snapshot].filter(item => item.tcpPort === peer.tcpPort && hostKey(item) === peer.displayName.trim().toLowerCase());
      const names = new Set(known.map(hostKey));
      if (names.size === 1) copy.hostname = known[0].hostname;
    }
    return copy;
  });
  const groups = new Map<string, Peer[]>();
  for (const peer of incoming) {
    const key = deviceKey(peer);
    groups.set(key, [...(groups.get(key) || []), peer]);
  }
  const result: Peer[] = [];
  for (const [key, group] of groups) {
    if (group.filter(peer => peer.status === 'ONLINE').length > 1) {
      result.push(...group);
      continue;
    }
    const ordered = [...group].sort((a, b) => Number(b.status === 'ONLINE') - Number(a.status === 'ONLINE') || b.lastSeenEpochMs - a.lastSeenEpochMs || a.id.localeCompare(b.id));
    const chosen = ordered[0];
    const related = [...group, ...previous.filter(peer => deviceKey(peer) === key)];
    const aliases = [...new Set(related.flatMap(peer => [peer.id, ...(peer.aliases || [])]))].filter(id => id !== chosen.id).sort();
    result.push({ ...chosen, ...(aliases.length ? { aliases } : {}) });
  }
  return result;
}
