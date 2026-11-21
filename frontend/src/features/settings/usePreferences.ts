import React, { useEffect, useState } from "react";
import { CONFIG } from "../../config/env";
import { electronBridge } from "../../integrations/electron/bridge";

import { useTheme } from './useTheme';
import { setupStatus, updatePreferences } from '../onboarding/preferences';

export function usePreferences() {
  const [activeTab, setActiveTab] = useState<'chats' | 'diagnostics' | 'groups'>('chats');

  const [chatFilter, setChatFilter] = useState<'all' | 'unread' | 'favorites' | 'online'>('all');

  const [favoritePeerIds, setFavoritePeerIds] = useState<string[]>(() => {
    if (typeof window !== 'undefined') {
      try {
        const stored = localStorage.getItem('lan_fav_peers');
        const parsed: unknown = stored ? JSON.parse(stored) : [];
        return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
      } catch {
        return [];
      }
    }
    return [];
  });

  // Private, per-install contact notes; these never enter peer or protocol data.
  const [contactLabels, setContactLabels] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem('lan_contact_labels') || '{}');
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
      return Object.fromEntries(Object.entries(parsed as Record<string, unknown>)
        .filter(([id, label]) => id.length <= 256 && typeof label === 'string' && label.trim().length > 0)
        .map(([id, label]) => [id, (label as string).trim().slice(0, 32)]));
    } catch { return {}; }
  });
  useEffect(() => {
    try { localStorage.setItem('lan_contact_labels', JSON.stringify(contactLabels)); } catch { /* local preferences may be unavailable */ }
  }, [contactLabels]);
  const setContactLabel = (peerId: string, rawLabel: string) => {
    const label = rawLabel.trim().slice(0, 32);
    setContactLabels(previous => {
      const next = { ...previous };
      if (label) next[peerId] = label;
      else delete next[peerId];
      return next;
    });
  };

  const [mutedConversationIds, setMutedConversationIds] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    const refresh = () => { void setupStatus().then(status => { if (active) setMutedConversationIds(status.mutedConversationIds || []); }); };
    refresh();
    window.addEventListener('lymora-preferences-changed', refresh);
    return () => { active = false; window.removeEventListener('lymora-preferences-changed', refresh); };
  }, []);
  const toggleConversationMute = async (conversationId: string) => {
    const muted = mutedConversationIds.includes(conversationId)
      ? mutedConversationIds.filter(id => id !== conversationId)
      : [...mutedConversationIds, conversationId];
    const saved = await updatePreferences({ mutedConversationIds: muted });
    setMutedConversationIds(saved.mutedConversationIds || []);
  };

  const { themeMode, setThemeMode, isLight, accent, setAccent } = useTheme();

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const [settingsTab, setSettingsTab] = useState<'general' | 'preferences' | 'privacy' | 'network' | 'appearance' | 'license' | 'support' | 'about'>('general');


  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');

  const [customIpInput, setCustomIpInput] = useState('');

  const [manualIp, setManualIp] = useState('');

  const [manualPort, setManualPort] = useState(CONFIG.tcpMessagePort.toString());

  const [manualName, setManualName] = useState('');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('lan_fav_peers', JSON.stringify(favoritePeerIds));
      } catch { }
    }
  }, [favoritePeerIds]);

  const toggleFavorite = (peerId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setFavoritePeerIds((prev) =>
      prev.includes(peerId) ? prev.filter((id) => id !== peerId) : [...prev, peerId]
    );
  };

  const [trayMemoryReclaimDelay, setTrayMemoryReclaimDelay] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('lan_tray_memory_reclaim_delay');
      if (saved !== null) { const delay = Number(saved); if (Number.isFinite(delay) && delay >= 0) return delay; }
    } catch { }
    return 60000; // default 60 seconds
  });

  const updateTrayMemoryReclaim = (delayMs: number) => {
    setTrayMemoryReclaimDelay(delayMs);
    try {
      localStorage.setItem('lan_tray_memory_reclaim_delay', delayMs.toString());
    } catch { }
    if (typeof window !== 'undefined' && electronBridge?.setTrayMemoryReclaim) {
      electronBridge.setTrayMemoryReclaim(delayMs);
    }
  };

  return {
    activeTab,
    setActiveTab,
    chatFilter,
    setChatFilter,
    favoritePeerIds,
    contactLabels,
    setContactLabel,
    mutedConversationIds,
    toggleConversationMute,
    themeMode,
    setThemeMode,
    accent,
    setAccent,
    isSettingsOpen,
    setIsSettingsOpen,
    isProfileOpen,
    setIsProfileOpen,
    settingsTab,
    setSettingsTab,
    isAddPeerOpen,
    setIsAddPeerOpen,
    searchQuery,
    setSearchQuery,
    customIpInput,
    setCustomIpInput,
    manualIp,
    setManualIp,
    manualPort,
    setManualPort,
    manualName,
    setManualName,
    toggleFavorite,
    trayMemoryReclaimDelay,
    updateTrayMemoryReclaim,
    isLight
  };
}
