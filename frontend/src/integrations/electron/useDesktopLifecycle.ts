import { useEffect } from "react";
import type { useConversations } from '../../features/messaging/useConversations';
import type { usePreferences } from '../../features/settings/usePreferences';
import { electronBridge } from "./bridge";

type Options = Pick<ReturnType<typeof useConversations>, 'setSelectedPeerId'|'selectedPeer'>
  & Pick<ReturnType<typeof usePreferences>, 'trayMemoryReclaimDelay'|'activeTab'|'setActiveTab'>
  & { selectedGroupId: string | null; routeGroup: (key: string) => boolean };

export function useDesktopLifecycle({ setSelectedPeerId, trayMemoryReclaimDelay,selectedPeer,activeTab,setActiveTab,selectedGroupId,routeGroup }: Options) {
  useEffect(()=>{
    const keys=activeTab==='groups'&&selectedGroupId?['group:'+selectedGroupId]:selectedPeer&&activeTab==='chats'?[selectedPeer.id,...(selectedPeer.aliases||[])]:null;
    electronBridge.setActiveConversation?.(keys);
    return()=>electronBridge.setActiveConversation?.(null);
  },[selectedPeer,activeTab,selectedGroupId]);
  useEffect(() => electronBridge.onOpenChat?.(({peerId}) => {
    if (!routeGroup(peerId)) { setSelectedPeerId(peerId); setActiveTab('chats'); }
  }), [routeGroup,setSelectedPeerId,setActiveTab]);
  useEffect(() => {
    let cancelled = false;
    if (typeof window !== 'undefined' && electronBridge?.getPendingChat) {
      electronBridge.getPendingChat().then((peerId: string | null) => {
        if (peerId && !cancelled) {
          if (!routeGroup(peerId)) { setSelectedPeerId(peerId); setActiveTab('chats'); }
        }
      }).catch(() => console.warn('[Desktop] Pending conversation unavailable.'));
    }
    // Also sync initial reclaim delay with main process
    if (typeof window !== 'undefined' && electronBridge?.setTrayMemoryReclaim) {
      electronBridge.setTrayMemoryReclaim(trayMemoryReclaimDelay);
    }
    return () => { cancelled = true; };
  }, [trayMemoryReclaimDelay, setSelectedPeerId, routeGroup, setActiveTab]);
}
