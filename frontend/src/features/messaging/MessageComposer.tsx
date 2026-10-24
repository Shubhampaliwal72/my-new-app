import { Activity, AlertTriangle, Paperclip, Send, X } from "lucide-react";
import { electronBridge } from "../../integrations/electron/bridge";
import type { usePeers } from '../contacts/usePeers';
import type { usePeerProbe } from '../diagnostics/usePeerProbe';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight' | 'setActiveTab'>
  & Pick<ReturnType<typeof useMessageActions>, 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof usePeers>, 'peers'>
  & Pick<ReturnType<typeof usePeerProbe>, 'handleRunPeerDiagnostic'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'textareaRef' | 'inputText' | 'handleTextareaChange'>;

export default function MessageComposer({
  isLight,
  sendErrorNotice,
  selectedPeer,
  peers,
  handleRunPeerDiagnostic,
  setSendErrorNotice,
  handleSendMessage,
  setActiveTab,
  textareaRef,
  inputText,
  handleTextareaChange
}: Props) {
  if (!selectedPeer) return null;
  return (<footer
    className={`p-3.5 sm:p-4 border-t transition-colors duration-200 backdrop-blur-2xl ${isLight
      ? 'bg-white/70 border-slate-200/80'
      : 'bg-slate-950/60 border-white/10'
      }`}
  >
    {/* Non-blocking error notification banner */}
    {sendErrorNotice && sendErrorNotice.peerId === selectedPeer.id && (
      <div className="mb-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-5xl mx-auto backdrop-blur-md animate-in fade-in">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold block text-amber-300">Message Delivery Issue</span>
            <span className="text-[11px] opacity-90 break-words font-mono">{sendErrorNotice.message}</span>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
          <button
            type="button"
            onClick={() => {
              const targetPeer = peers.find((p) => p.id === sendErrorNotice.peerId) || selectedPeer;
              if (targetPeer) handleRunPeerDiagnostic(targetPeer);
            }}
            className="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 font-semibold text-[11px] cursor-pointer transition-colors border border-emerald-500/40 flex items-center gap-1"
          >
            <Activity className="w-3 h-3 text-emerald-400" />
            Diagnose Link
          </button>
          <button
            type="button"
            onClick={async () => {
              if (typeof window !== 'undefined' && electronBridge?.fixFirewallElevation) {
                try {
                  await electronBridge.fixFirewallElevation();
                  setSendErrorNotice((prev) =>
                    prev
                      ? {
                        ...prev,
                        message: 'Firewall setup launched. Click "Yes" on the Windows elevation prompt to allow ports 8888 & 8889.',
                      }
                      : null
                  );
                } catch { }
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-amber-300 font-medium text-[11px] cursor-pointer transition-colors border border-amber-500/40"
          >
            Fix Local Firewall
          </button>
          <button
            type="button"
            onClick={() => setSendErrorNotice(null)}
            className="p-1 hover:bg-amber-500/20 rounded-md text-amber-400 cursor-pointer shrink-0"
            title="Dismiss notification"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}

    <form onSubmit={handleSendMessage} className="flex items-center gap-2.5 max-w-5xl mx-auto">
      <button
        type="button"
        onClick={() => setActiveTab('files')}
        title="Send a file over LAN"
        className={`p-2.5 rounded-2xl transition-all duration-200 cursor-pointer backdrop-blur-md active:scale-95 ${isLight
          ? 'hover:bg-slate-200/70 text-slate-600 bg-white/70 border border-slate-200/80 shadow-xs'
          : 'hover:bg-white/10 text-slate-300 bg-slate-900/60 border border-white/10'
          }`}
      >
        <Paperclip className="w-4.5 h-4.5" />
      </button>

      <div
        className={`flex-1 border rounded-2xl px-4 py-2 transition-all duration-200 backdrop-blur-xl ${isLight
          ? 'bg-white/80 border-slate-200 text-slate-900 focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-500/50 shadow-xs'
          : 'bg-slate-900/65 border-white/10 text-slate-100 focus-within:ring-2 focus-within:ring-emerald-500/25 focus-within:border-emerald-500/40'
          }`}
      >
        <textarea

          ref={textareaRef}
          rows={1}
          value={inputText}
          onChange={handleTextareaChange}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSendMessage(e);
            }
          }}
          placeholder={`Message ${selectedPeer.displayName}... (Enter to send)`}
          className={`w-full bg-transparent text-xs resize-none focus:outline-none max-h-32 leading-relaxed ${isLight ? 'text-slate-900 placeholder:text-slate-400' : 'text-slate-100 placeholder:text-slate-400'
            }`}

        />
        {inputText.length > 18000 && (
          <div className="flex items-center justify-between mt-1 text-[10px] font-mono select-none">
            <span className={inputText.length > 20000 ? 'text-rose-400 font-bold' : 'text-amber-400'}>
              {inputText.length > 20000
                ? 'Message exceeds 20,000 character limit (use LAN File Transfer)'
                : `${inputText.length.toLocaleString()} / 20,000`}
            </span>
          </div>
        )}
      </div>
      <button

        type="submit"
        disabled={!inputText.trim() || inputText.length > 20000}
        aria-label="Send message"
        title="Send message (Enter)"
        className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-teal-500 to-emerald-400 hover:from-teal-400 hover:to-emerald-300 text-slate-950 flex items-center justify-center font-bold cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed shadow-md shadow-emerald-500/25 active:scale-95 transition-all shrink-0"

      >
        <Send className="w-4 h-4 ml-0.5 text-slate-950" />
      </button>

    </form>
  </footer>);
}
