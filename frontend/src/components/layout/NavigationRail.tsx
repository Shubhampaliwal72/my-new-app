import { Activity, FolderUp, MessageSquare, Settings } from "lucide-react";
import type { usePeers } from '../../features/contacts/usePeers';
import type { useConversations } from '../../features/messaging/useConversations';
import type { usePreferences } from '../../features/settings/usePreferences';
import { getInitials } from "../IdentityCard";

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setActiveTab' | 'activeTab' | 'setIsSettingsOpen' | 'isSettingsOpen' | 'setIsProfileOpen' | 'isProfileOpen'>
  & Pick<ReturnType<typeof useConversations>, 'totalUnreadCount'>
  & Pick<ReturnType<typeof usePeers>, 'myDisplayName' | 'myProfile'>;

export default function NavigationRail({
  isLight,
  setActiveTab,
  activeTab,
  totalUnreadCount,
  setIsSettingsOpen,
  isSettingsOpen,
  setIsProfileOpen,
  myDisplayName,
  myProfile,
  isProfileOpen
}: Props) {
  return (<nav
    className={`w-16 border-r flex flex-col items-center py-3.5 justify-between shrink-0 select-none z-10 transition-colors duration-200 backdrop-blur-2xl ${isLight
      ? 'bg-white/60 border-slate-200/70'
      : 'bg-slate-950/50 border-white/10'
      }`}
  >
    {/* Top Icons: Chats & Network */}
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Chats Tab */}
      <button
        onClick={() => setActiveTab('chats')}
        title="Chats"
        className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${activeTab === 'chats'
          ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
          : `rounded-xl ${isLight
            ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
            : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
          }`
          }`}
      >
        <MessageSquare className="w-4.5 h-4.5" />
        {totalUnreadCount > 0 && (
          <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 text-[9px] font-bold text-white flex items-center justify-center shadow-sm shadow-emerald-500/40">
            {totalUnreadCount}
          </span>
        )}
      </button>

      {/* Network Diagnostics Tab */}
      <button
        onClick={() => setActiveTab('diagnostics')}
        title="Network Diagnostics & Topology"
        className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${activeTab === 'diagnostics'
          ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
          : `rounded-xl ${isLight
            ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
            : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
          }`
          }`}
      >
        <Activity className="w-4.5 h-4.5" />
      </button>
    </div>

    {/* Bottom Icons: Media & Files above Settings & Profile */}
    <div className="flex flex-col items-center gap-3 w-full">
      {/* Media Part / Files */}
      <button
        onClick={() => setActiveTab('files')}
        title="Shared Media & Files"
        className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer relative group ${activeTab === 'files'
          ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
          : `rounded-xl ${isLight
            ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
            : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
          }`
          }`}
      >
        <FolderUp className="w-4.5 h-4.5" />
      </button>

      {/* Settings Tab */}
      <button
        onClick={() => {
          setIsSettingsOpen(true);

        }}
        title="Settings"
        className={`w-10 h-10 flex items-center justify-center transition-all duration-200 cursor-pointer ${isSettingsOpen
          ? 'rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 text-slate-950 shadow-md shadow-emerald-500/25 ring-2 ring-emerald-400/40 scale-105 font-bold'
          : `rounded-xl ${isLight
            ? 'text-slate-600 hover:bg-white/80 hover:text-slate-900 border border-transparent hover:border-slate-200/60 hover:shadow-xs'
            : 'text-slate-400 hover:bg-white/5 hover:text-slate-100 border border-transparent hover:border-white/10'
          }`
          }`}
      >
        <Settings className="w-4.5 h-4.5" />
      </button>

      {/* Profile Avatar Icon */}
      <button
        onClick={() => setIsProfileOpen(true)}
        title={`Station: ${myDisplayName || myProfile.hostname || 'My Device'} - Click to view profile`}
        className={`relative w-10 h-10 rounded-2xl flex items-center justify-center transition-all duration-200 hover:scale-105 cursor-pointer mt-1 ${isProfileOpen ? 'ring-2 ring-emerald-400' : ''
          }`}
      >
        <div className="w-8.5 h-8.5 rounded-xl bg-gradient-to-tr from-teal-600 to-emerald-500 text-white font-bold text-xs flex items-center justify-center shadow-md shadow-emerald-500/20 border border-white/20">
          {getInitials(myDisplayName || myProfile.hostname || 'User')}
        </div>
        <span
          className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full ring-2 ${isLight ? 'ring-white' : 'ring-slate-950'
            } bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]`}
        />
      </button>
    </div>
  </nav>);
}
