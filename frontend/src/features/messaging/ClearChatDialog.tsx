import { Trash2, Users, X } from "lucide-react";
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof useMessageActions>, 'setIsClearChatModalOpen' | 'handleConfirmClearChat'>;

export default function ClearChatDialog({ isLight, selectedPeer, setIsClearChatModalOpen, handleConfirmClearChat }: Props) {
  if (!selectedPeer) return null;
  return (<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-md p-4 animate-in fade-in-50">
    <div
      className={`border rounded-3xl w-full max-w-md overflow-hidden shadow-2xl transition-all backdrop-blur-2xl ${isLight ? 'bg-white/95 border-slate-200/90 shadow-black/15' : 'bg-slate-900/95 border-white/20 shadow-black/50'
        }`}
    >
      {/* Header */}
      <div className={`p-5 border-b flex items-center justify-between ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center border border-rose-500/30">
            <Trash2 className="w-5 h-5" />
          </div>
          <div>
            <h3 className={`text-base font-bold font-sans ${isLight ? 'text-slate-900' : 'text-slate-100'}`}>
              Clear Messages
            </h3>
            <p className="text-xs text-slate-400 font-sans">
              Delete conversation with {selectedPeer.displayName}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setIsClearChatModalOpen(false)}
          className="p-1.5 rounded-xl hover:bg-slate-500/10 text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Modal Body */}
      <div className="p-6 space-y-4">
        <p className={`text-xs leading-relaxed ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
          Are you sure you want to delete all messages in this conversation permanently? Choose how you want to clear:
        </p>

        <div className="space-y-2.5 pt-1">
          {/* Option 1: Delete only on my end */}
          <button
            type="button"
            onClick={() => handleConfirmClearChat('me')}
            className={`w-full p-3.5 rounded-2xl border text-left transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-start gap-3 ${isLight
              ? 'border-slate-200/90 bg-slate-50/80 hover:bg-rose-50/60 hover:border-rose-300 text-slate-800'
              : 'border-white/10 bg-slate-800/50 hover:bg-rose-500/10 hover:border-rose-500/30 text-slate-200'
              }`}
          >
            <div className="w-8 h-8 rounded-xl bg-slate-500/15 flex items-center justify-center shrink-0 mt-0.5 text-slate-400">
              <Trash2 className="w-4 h-4 text-slate-400" />
            </div>
            <div>
              <div className="text-xs font-bold font-sans flex items-center gap-1.5">
                <span>Delete for me only</span>
              </div>
              <p className="text-[11px] text-slate-400 font-sans mt-0.5">
                Permanently removes all messages from your device. {selectedPeer.displayName} keeps their copy.
              </p>
            </div>
          </button>

          {/* Option 2: Delete on both ends (everyone) */}
          <button
            type="button"
            onClick={() => handleConfirmClearChat('everyone')}
            className="w-full p-3.5 rounded-2xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 text-left transition-all duration-200 cursor-pointer active:scale-[0.99] flex items-start gap-3"
          >
            <div className="w-8 h-8 rounded-xl bg-rose-500/20 flex items-center justify-center shrink-0 mt-0.5 text-rose-400">
              <Users className="w-4 h-4 text-rose-400" />
            </div>
            <div>
              <div className="text-xs font-bold font-sans text-rose-400 flex items-center gap-1.5">
                <span>Delete for everyone (both ends)</span>
                <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">Both devices</span>
              </div>
              <p className="text-[11px] text-rose-300/80 font-sans mt-0.5">
                Permanently deletes messages on your device AND sends a command to wipe them on {selectedPeer.displayName}'s device.
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Modal Footer */}
      <div className={`p-4 border-t flex items-center justify-end ${isLight ? 'border-slate-200/80 bg-slate-50/50' : 'border-white/10 bg-slate-950/40'}`}>
        <button
          type="button"
          onClick={() => setIsClearChatModalOpen(false)}
          className={`px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-all ${isLight ? 'text-slate-600 hover:bg-slate-200/70' : 'text-slate-400 hover:bg-white/10 text-slate-200'
            }`}
        >
          Cancel
        </button>
      </div>
    </div>
  </div>);
}
