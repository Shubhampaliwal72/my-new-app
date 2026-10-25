import React, { useEffect, useLayoutEffect, useState } from "react";
import { CONFIG } from "../../config/env";
import { electronBridge } from "../../integrations/electron/bridge";

export function usePreferences() {
  const [activeTab, setActiveTab] = useState<'chats' | 'diagnostics'>('chats');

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

  const [themeMode, setThemeMode] = useState<'dark' | 'light'>(() => { try { const saved=localStorage.getItem('lan_theme'); if(saved==='dark'||saved==='light')return saved; } catch {} return CONFIG.defaultTheme; });

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [isProfileOpen, setIsProfileOpen] = useState(false);

  const [settingsTab, setSettingsTab] = useState<'general' | 'network' | 'appearance'>('general');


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

  useLayoutEffect(() => {
    document.documentElement.dataset.theme=themeMode;
    document.documentElement.classList.toggle('dark',themeMode==='dark');
    try { localStorage.setItem('lan_theme',themeMode); } catch {}
  },[themeMode]);
  const isLight = themeMode === 'light';
  return {
    activeTab,
    setActiveTab,
    chatFilter,
    setChatFilter,
    favoritePeerIds,
    themeMode,
    setThemeMode,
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
