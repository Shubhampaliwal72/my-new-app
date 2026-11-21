import { useMemo } from "react";
import type { useConversations } from '../messaging/useConversations';
import type { usePreferences } from '../settings/usePreferences';
import type { usePeers } from './usePeers';

type Options = Pick<ReturnType<typeof usePreferences>, 'searchQuery' | 'chatFilter' | 'favoritePeerIds' | 'contactLabels'>
  & Pick<ReturnType<typeof usePeers>, 'peers' | 'isPeerSelf'>
  & Pick<ReturnType<typeof useConversations>, 'peerUnreadCounts' | 'messages'>;

export function useContactFilter({ searchQuery, peers, isPeerSelf, chatFilter, favoritePeerIds, contactLabels, peerUnreadCounts, messages }: Options) {
  const filteredPeers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();

    const remotePeers = peers.filter((p) => {
      // Exclude own machine from remote chat list
      if (isPeerSelf(p)) return false;

      const matchesSearch =
        !q ||
        p.displayName.toLowerCase().includes(q) ||
        (p.hostname && p.hostname.toLowerCase().includes(q)) ||
        (contactLabels[p.id] && contactLabels[p.id].toLowerCase().includes(q)) ||
        p.ipAddress.includes(q);

      if (!matchesSearch) return false;

      if (chatFilter === 'favorites') {
        return favoritePeerIds.includes(p.id);
      }
      if (chatFilter === 'online') {
        return p.status === 'ONLINE';
      }
      if (chatFilter === 'unread') {
        const count = peerUnreadCounts[p.id] || 0;
        return count > 0;
      }
      return true;
    });

    // Requirement: Never list own machine in peers list
    return remotePeers;
  }, [peers, searchQuery, chatFilter, favoritePeerIds, contactLabels, messages, isPeerSelf, peerUnreadCounts]);
  const favoriteCount = peers.filter(peer => !isPeerSelf(peer) && favoritePeerIds.includes(peer.id)).length;
  const remote=peers.filter(peer=>!isPeerSelf(peer));
  const filterCounts={all:remote.length,online:remote.filter(peer=>peer.status==='ONLINE').length,unread:remote.filter(peer=>(peerUnreadCounts[peer.id]||0)>0).length,favorites:favoriteCount};
  return { filteredPeers, favoriteCount, filterCounts };
}
