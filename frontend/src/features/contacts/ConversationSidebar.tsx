import { Plus, Radio, RefreshCw, Search, Star, UserPlus, X } from "lucide-react";
import IdentityCard from "../../components/IdentityCard";
import { CONFIG } from "../../config/env";
import type { useConversations } from '../messaging/useConversations';
import type { useMessagingEvents } from '../messaging/useMessagingEvents';
import type { usePreferences } from '../settings/usePreferences';
import type { useContactFilter } from './useContactFilter';
import type { usePeers } from './usePeers';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setIsAddPeerOpen' | 'searchQuery' | 'setSearchQuery' | 'setChatFilter' | 'chatFilter' | 'favoritePeerIds' | 'toggleFavorite' | 'setActiveTab'>
  & Pick<ReturnType<typeof usePeers>, 'peers' | 'isPeerSelf' | 'onlineRemotePeersCount' | 'myDisplayName' | 'myProfile' | 'reconnectPeer'>
  & Pick<ReturnType<typeof useConversations>, 'totalUnreadCount' | 'selectedPeerId' | 'messages' | 'peerUnreadCounts' | 'setSelectedPeerId' | 'markLocalConversationAsRead'>
  & Pick<ReturnType<typeof useContactFilter>, 'filteredPeers'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers'>;

export default function ConversationSidebar({
  isLight,
  peers,
  isPeerSelf,
  setIsAddPeerOpen,
  searchQuery,
  setSearchQuery,
  setChatFilter,
  chatFilter,
  onlineRemotePeersCount,
  totalUnreadCount,
  filteredPeers,
  selectedPeerId,
  messages,
  favoritePeerIds,
  myDisplayName,
  myProfile,
  peerUnreadCounts,
  toggleFavorite,
  typingPeers,
  reconnectPeer,
  setSelectedPeerId,
  setActiveTab,
  markLocalConversationAsRead
}: Props) {
  return (<aside
    className={`w-80 sm:w-88 border-r flex flex-col shrink-0 select-none transition-colors duration-200 backdrop-blur-2xl ${isLight
      ? 'bg-white/70 border-slate-200/80'
      : 'bg-slate-950/60 border-white/10'
      }`}
  >
    {/* Top Title with Single Canonical "Add Device" button */}
    <div className="p-4 pb-2.5 flex items-center justify-between">
      <div className="flex items-center gap-2">
        <h1 className={`text-xl font-bold tracking-tight font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
          Peers
        </h1>
        <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full ${isLight ? 'bg-slate-200/70 text-slate-700' : 'bg-slate-800/80 text-emerald-400 border border-emerald-500/20'
          }`}>
          {peers.filter((p) => !isPeerSelf(p)).length}
        </span>
      </div>

      {/* Canonical Add Device Button */}
      <button
        onClick={() => setIsAddPeerOpen(true)}
        title="Add Device manually by IP"
        className={`px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 backdrop-blur-md active:scale-95 ${isLight
          ? 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 border border-emerald-500/30'
          : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30'
          }`}
      >
        <UserPlus className="w-3.5 h-3.5" />
        <span className="text-xs font-semibold font-sans">Add IP</span>
      </button>
    </div>

    {/* 1. SEARCH BOX ON TOP */}
    <div className="px-3.5 pt-1 pb-2.5">
      <div className="relative flex items-center">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
        <input

          type="text"
          placeholder="Search peers or messages..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className={`w-full pl-9.5 pr-8 py-2 border rounded-xl text-xs font-sans transition-all duration-200 backdrop-blur-md focus:outline-none ${isLight
            ? 'bg-white/80 border-slate-200 text-slate-900 focus:bg-white focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500/50 placeholder:text-slate-400'
            : 'bg-slate-900/60 border-white/10 text-slate-100 focus:bg-slate-900 focus:ring-2 focus:ring-emerald-500/25 focus:border-emerald-500/40 placeholder:text-slate-400'
            }`}

        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery('')}
            className="absolute right-2.5 p-0.5 text-slate-400 hover:text-slate-200 cursor-pointer"
            title="Clear search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>

    {/* 2. FILTER SEGMENTED CONTROLS */}
    <div className="px-3.5 pb-2.5">
      <div className={`p-1 rounded-xl flex items-center gap-1 border backdrop-blur-md ${isLight ? 'bg-slate-200/50 border-slate-200/80' : 'bg-slate-900/50 border-white/5'
        }`}>
        <button
          onClick={() => setChatFilter('all')}
          className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 text-center ${chatFilter === 'all'
            ? isLight
              ? 'bg-white text-emerald-700 font-bold shadow-xs'
              : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
            : isLight
              ? 'text-slate-600 hover:text-slate-900'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          All
        </button>

        <button
          onClick={() => setChatFilter('online')}
          className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center gap-1.5 ${chatFilter === 'online'
            ? isLight
              ? 'bg-white text-emerald-700 font-bold shadow-xs'
              : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
            : isLight
              ? 'text-slate-600 hover:text-slate-900'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          <span>Online</span>
          <span className="text-[10px] font-mono px-1 rounded-md bg-emerald-500/15 text-emerald-500 dark:text-emerald-300 font-semibold">
            {onlineRemotePeersCount}
          </span>
        </button>

        <button
          onClick={() => setChatFilter('unread')}
          className={`flex-1 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center gap-1 ${chatFilter === 'unread'
            ? isLight
              ? 'bg-white text-emerald-700 font-bold shadow-xs'
              : 'bg-slate-800/90 text-emerald-300 font-bold shadow-sm border border-emerald-500/20'
            : isLight
              ? 'text-slate-600 hover:text-slate-900'
              : 'text-slate-400 hover:text-slate-200'
            }`}
        >
          <span>Unread</span>
          {totalUnreadCount > 0 && (
            <span className="w-3.5 h-3.5 rounded-full bg-emerald-500 text-[9px] font-extrabold text-white flex items-center justify-center">
              {totalUnreadCount}
            </span>
          )}
        </button>

        <button
          onClick={() => setChatFilter('favorites')}
          className={`py-1 px-2 rounded-lg text-xs font-medium cursor-pointer transition-all duration-200 flex items-center justify-center ${chatFilter === 'favorites'
            ? isLight
              ? 'bg-white text-amber-600 font-bold shadow-xs'
              : 'bg-slate-800/90 text-amber-300 font-bold shadow-sm border border-amber-500/20'
            : isLight
              ? 'text-slate-600 hover:text-slate-900'
              : 'text-slate-400 hover:text-slate-200'
            }`}
          title="Favourites"
        >
          <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
        </button>
      </div>
    </div>

    {/* 3. DEVICES / CHATS LIST */}
    <div className="flex-1 overflow-y-auto px-2.5 py-1 space-y-1.5 flex flex-col">
      {filteredPeers.length === 0 ? (
        <div className="p-6 text-center space-y-3.5 my-auto flex flex-col items-center justify-center">
          <div className="w-14 h-14 rounded-3xl bg-emerald-500/10 text-emerald-400 flex items-center justify-center border border-emerald-500/20 shadow-inner">
            <Radio className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <p className={`text-xs font-semibold font-sans ${isLight ? 'text-slate-800' : 'text-slate-200'}`}>
              {searchQuery
                ? 'No matching peers found'
                : chatFilter !== 'all'
                  ? `No ${chatFilter} peers`
                  : 'Scanning local network...'}
            </p>
            <p className={`text-[11px] mt-1 leading-relaxed font-sans max-w-[210px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              {peers.length === 0
                ? `Listening on UDP ${CONFIG.udpDiscoveryPort}. Other PCs running ${CONFIG.appName} on the same Wi-Fi will appear automatically.`
                : 'Adjust your search query or filter tabs.'}
            </p>
          </div>
          {peers.length === 0 && (
            <button
              onClick={() => setIsAddPeerOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 hover:from-teal-400 hover:to-emerald-400 text-white text-xs font-semibold font-sans transition-all cursor-pointer shadow-md shadow-emerald-500/20"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Device Manually</span>
            </button>
          )}
        </div>
      ) : (
        filteredPeers.map((peer) => {
          const isSelf = peer.id === 'self-station';
          const isSelected = selectedPeerId === peer.id;
          const pMsgs = messages[peer.id] || [];
          const lastMsg = pMsgs[pMsgs.length - 1];
          const isFav = favoritePeerIds.includes(peer.id);

          return (
            <IdentityCard

              key={peer.id}
              isSelf={isSelf}
              displayName={isSelf ? (myDisplayName || myProfile.hostname || 'My Device') : peer.displayName}
              hostname={isSelf ? (myProfile.hostname || 'DESKTOP-LAN') : (peer.hostname && !/^[0-9.:]+$/.test(peer.hostname) && !peer.hostname.includes(peer.ipAddress) ? peer.hostname : (peer.displayName || 'Peer'))}
              ipAddress={peer.ipAddress}
              tcpPort={peer.tcpPort}
              status={isSelf ? 'ONLINE' : peer.status}
              isSelected={isSelected}
              isLight={isLight}
              isFavorite={isFav}
              unreadCount={peerUnreadCounts[peer.id] || 0}
              onToggleFavorite={(e) => toggleFavorite(peer.id, e)}
              subtitle={
                typingPeers.has(peer.id) || typingPeers.has(peer.displayName) || typingPeers.has(peer.ipAddress)
                  ? 'typing...'
                  : lastMsg
                    ? (lastMsg.outgoing ? `✓ ${lastMsg.body}` : lastMsg.body)
                    : isSelf
                      ? 'Message yourself · Active Link'
                      : undefined
              }
              rightAction={
                <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <span
                    className={`text-[9px] font-mono px-2 py-0.5 rounded-md ${peer.status === 'ONLINE' || isSelf
                      ? 'text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 font-bold'
                      : 'text-amber-400 bg-amber-400/10 border border-amber-400/20'
                      }`}
                  >
                    {peer.status === 'ONLINE' || isSelf ? 'ONLINE' : 'OFFLINE'}
                  </span>
                  {peer.status === 'OFFLINE' && !isSelf && (
                    <button
                      type="button"
                      title="Re-ping offline peer now"
                      onClick={() => reconnectPeer(peer)}
                      className="p-1 text-slate-400 hover:text-emerald-400 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              }
              onClick={() => {
                setSelectedPeerId(peer.id);
                setActiveTab('chats');
                markLocalConversationAsRead(peer.id);
              }}

            />
          );
        })
      )}
    </div>

    {/* Sidebar Footer Info */}
    <div
      className={`p-3 border-t flex items-center justify-between text-[11px] backdrop-blur-md ${isLight ? 'bg-white/50 border-slate-200/80 text-slate-600' : 'bg-slate-950/60 border-white/10 text-slate-400'
        }`}
    >
      <div className="flex items-center gap-1.5">
        <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
        <span className="font-medium text-xs font-mono">Port {myProfile.tcpPort || CONFIG.tcpMessagePort} TCP</span>
      </div>
      <span className="text-[10px] text-slate-500 font-mono">LAN Broadcast {CONFIG.udpDiscoveryPort}</span>
    </div>
  </aside>);
}
