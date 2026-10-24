import { Paperclip, Star, Trash2 } from "lucide-react";
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'toggleFavorite' | 'favoritePeerIds' | 'setActiveTab'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'typingPeers' | 'isLocallyTypingRef'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen'>;

export default function ConversationHeader({ isLight, selectedPeer, typingPeers, isLocallyTypingRef, setIsClearChatModalOpen, toggleFavorite, favoritePeerIds, setActiveTab }: Props) {
  if (!selectedPeer) return null;
  return (<header
    className={`h-15 border-b px-5 flex items-center justify-between shrink-0 transition-colors duration-200 backdrop-blur-2xl ${isLight
      ? 'bg-white/70 border-slate-200/80 shadow-xs'
      : 'bg-slate-950/60 border-white/10 shadow-lg shadow-black/20'
      }`}
  >
    <div className="flex items-center gap-3">
      <div className="relative">
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white flex items-center justify-center font-bold text-xs shadow-md shadow-emerald-500/20 border border-white/20">
          {selectedPeer.displayName.substring(0, 2).toUpperCase()}
        </div>
        <span
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${isLight ? 'ring-white' : 'ring-slate-950'
            } ${selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]' : 'bg-slate-400'}`}
        />
      </div>
      <div>
        <div className={`text-sm font-bold font-sans tracking-tight flex items-center gap-1.5 ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
          <span>{selectedPeer.id === 'self-station' ? `${selectedPeer.displayName} (You)` : selectedPeer.displayName}</span>
        </div>
        {selectedPeer && (typingPeers.has(selectedPeer.id) || typingPeers.has(selectedPeer.displayName) || typingPeers.has(selectedPeer.ipAddress) || (selectedPeer.id === 'self-station' && isLocallyTypingRef.current)) ? (
          <div className="text-[11px] font-sans font-medium text-emerald-400 flex items-center gap-1.5 animate-pulse">
            <span className="flex items-center gap-0.5">
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.3s]" />
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce [animation-delay:-0.15s]" />
              <span className="w-1.5 h-1.5 bg-emerald-400 rounded-full animate-bounce" />
            </span>
            <span>typing...</span>
          </div>
        ) : (
          <div className="text-xs flex items-center gap-1.5">
            {selectedPeer.status === 'ONLINE' || selectedPeer.id === 'self-station' ? (
              <span className="text-emerald-500 dark:text-emerald-400 font-sans font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
                Online
              </span>
            ) : (
              <span className="text-slate-400 font-sans font-medium flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400" />
                Offline
              </span>
            )}
          </div>
        )}
      </div>
    </div>

    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setIsClearChatModalOpen(true)}
        title="Clear all messages in this conversation"
        className={`px-3 py-1.5 rounded-xl transition-all duration-200 cursor-pointer flex items-center gap-1.5 text-xs font-semibold backdrop-blur-md active:scale-95 border ${isLight
          ? 'bg-rose-50/80 hover:bg-rose-100 text-rose-700 border-rose-200/80 shadow-xs'
          : 'bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border-rose-500/30'
          }`}
      >
        <Trash2 className="w-3.5 h-3.5 text-rose-500" />
        <span className="hidden sm:inline">Clear Chat</span>
      </button>

      <button
        type="button"
        onClick={() => toggleFavorite(selectedPeer.id)}
        title={favoritePeerIds.includes(selectedPeer.id) ? 'Remove Favorite' : 'Add to Favorites'}
        className={`p-2 rounded-xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${isLight
          ? 'hover:bg-slate-200/60 text-slate-600'
          : 'hover:bg-white/10 text-slate-300'
          }`}
      >
        <Star
          className={`w-4 h-4 ${favoritePeerIds.includes(selectedPeer.id)
            ? 'fill-amber-400 text-amber-400'
            : 'text-slate-400'
            }`}
        />
      </button>

      <button
        type="button"
        onClick={() => setActiveTab('files')}
        title="Send File"
        className={`p-2 rounded-xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${isLight ? 'hover:bg-slate-200/60 text-slate-600' : 'hover:bg-white/10 text-slate-300'
          }`}
      >
        <Paperclip className="w-4 h-4" />
      </button>
    </div>
  </header>);
}
