import {lazy,Suspense,useEffect,useLayoutEffect,useRef,useState} from 'react';
import type {useFileSharing} from './useFileSharing';
import { Activity, AlertTriangle, Send, X, Plus, Smile, Loader2 } from "lucide-react";
import { electronBridge } from "../../integrations/electron/bridge";
import type { usePeers } from '../contacts/usePeers';
import type { usePeerProbe } from '../diagnostics/usePeerProbe';
import type { usePreferences } from '../settings/usePreferences';
import type { useConversations } from './useConversations';
import type { useMessageActions } from './useMessageActions';
import type { useMessagingEvents } from './useMessagingEvents';

const EmojiPickerPanel=lazy(()=>import('./EmojiPickerPanel'));

type Props = Pick<ReturnType<typeof usePreferences>, 'isLight'>
  & Pick<ReturnType<typeof useMessageActions>, 'sendErrorNotice' | 'setSendErrorNotice' | 'handleSendMessage'>
  & Pick<ReturnType<typeof useConversations>, 'selectedPeer'>
  & Pick<ReturnType<typeof usePeers>, 'peers'>
  & Pick<ReturnType<typeof usePeerProbe>, 'handleRunPeerDiagnostic'>
  & Pick<ReturnType<typeof useMessagingEvents>, 'textareaRef' | 'inputText' | 'handleTextareaChange'|'changeInputText'> & Pick<ReturnType<typeof useFileSharing>,'handleSendFile'|'fileUploadName'|'fileError'>;

export default function MessageComposer({
  isLight,
  sendErrorNotice,
  selectedPeer,
  peers,
  handleRunPeerDiagnostic,
  setSendErrorNotice,
  handleSendMessage,
  textareaRef,
  inputText,
  handleTextareaChange,changeInputText,handleSendFile,fileUploadName,fileError
}: Props) {
  const [emojiOpen,setEmojiOpen]=useState(false);
  const picker=useRef<HTMLDivElement>(null),fileInput=useRef<HTMLInputElement>(null);
  useEffect(()=>{setEmojiOpen(false)},[selectedPeer?.id]);
  useEffect(()=>{
    if(!emojiOpen)return;
    const close=(event:PointerEvent)=>{if(event.target instanceof Node&&!picker.current?.contains(event.target))setEmojiOpen(false)};
    const escape=(event:KeyboardEvent)=>{if(event.key==='Escape'){setEmojiOpen(false);textareaRef.current?.focus()}};
    document.addEventListener('pointerdown',close);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',close);document.removeEventListener('keydown',escape)};
  },[emojiOpen,textareaRef]);
  useLayoutEffect(()=>{const field=textareaRef.current;if(field){field.style.height='auto';field.style.height=Math.min(field.scrollHeight,128)+'px'}},[inputText,textareaRef]);
  const insertEmoji=(emoji:string)=>{
    const start=textareaRef.current?.selectionStart??inputText.length,end=textareaRef.current?.selectionEnd??start;
    changeInputText(inputText.slice(0,start)+emoji+inputText.slice(end));setEmojiOpen(false);
    requestAnimationFrame(()=>{textareaRef.current?.focus();textareaRef.current?.setSelectionRange(start+emoji.length,start+emoji.length)});
  };
  const composerKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey) return;
    if (event.shiftKey) {
      // Windows does not consistently insert a line for Ctrl+Shift+Enter.
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        const field = event.currentTarget, start = field.selectionStart, end = field.selectionEnd;
        changeInputText(inputText.slice(0, start) + '\n' + inputText.slice(end));
        requestAnimationFrame(() => { field.setSelectionRange(start + 1, start + 1); });
      }
      return;
    }
    event.preventDefault();
    if (!event.repeat) handleSendMessage(event);
  };
  if (!selectedPeer) return null;
  return (<footer
    className="conversation-composer p-3.5 sm:p-4"
  >
    {/* Non-blocking error notification banner */}
    {sendErrorNotice && sendErrorNotice.peerId === selectedPeer.id && (
      <div className="mb-2.5 px-3.5 py-2.5 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-warning text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 max-w-5xl mx-auto backdrop-blur-md animate-in fade-in">
        <div className="flex items-start gap-2 min-w-0">
          <AlertTriangle className="w-4 h-4 text-warning shrink-0 mt-0.5" />
          <div className="min-w-0">
            <span className="font-semibold block text-warning">Message Delivery Issue</span>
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
            className="px-2.5 py-1 rounded-lg bg-accent/20 hover:bg-slate-500/10 text-highlight font-semibold text-[11px] cursor-pointer transition-colors border border-accent/40 flex items-center gap-1"
          >
            <Activity className="w-3 h-3 text-highlight" />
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
                        message: 'Firewall setup launched. Approve the Windows prompt to allow local network messaging.',
                      }
                      : null
                  );
                } catch { }
              }
            }}
            className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 text-warning font-medium text-[11px] cursor-pointer transition-colors border border-amber-500/40"
          >
            Fix Local Firewall
          </button>
          <button
            type="button"
            onClick={() => setSendErrorNotice(null)}
            className="p-1 hover:bg-amber-500/20 rounded-md text-warning cursor-pointer shrink-0"
            aria-label="Dismiss delivery notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    )}

    <div className="message-composer-wrap">
      {fileError&&<p className="composer-file-error" role="alert">{fileError}</p>}
      {fileUploadName&&<p className="composer-file-status" role="status"><Loader2 size={14} className="animate-spin"/>Uploading {fileUploadName}…</p>}
      <form onSubmit={handleSendMessage} className="message-composer-bar">
        <input ref={fileInput} type="file" hidden onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void handleSendFile(file)}}/>
        <button type="button" className="composer-tool" aria-label="Attach a file" data-tooltip={selectedPeer.id==='self-station'?'Files can be sent to another device':fileUploadName?'A file is uploading':'Send a file (up to 25 MB)'} disabled={!!fileUploadName||selectedPeer.id==='self-station'} onClick={()=>fileInput.current?.click()}><Plus size={23}/></button>
        <div ref={picker} className="composer-emoji-anchor">
          <button type="button" className="composer-tool" aria-label="Choose emoji" aria-expanded={emojiOpen} onClick={()=>setEmojiOpen(!emojiOpen)}><Smile size={23}/></button>
          {emojiOpen&&<div className="composer-emoji-popup" role="dialog" aria-label="Emoji picker"><Suspense fallback={<div className="composer-emoji-loading">Loading emoji…</div>}><EmojiPickerPanel isLight={isLight} onPick={insertEmoji}/></Suspense></div>}
        </div>
        <textarea ref={textareaRef} rows={1} value={inputText} onChange={handleTextareaChange} aria-label="Message" placeholder="Type a message" className="composer-textarea" aria-describedby="composer-shortcuts" onKeyDown={composerKeyDown}/>
        <button type="submit" disabled={!inputText.trim()||inputText.length>20000} aria-label="Send message" data-tooltip="Send message (Enter or Ctrl+Enter)" className="composer-send"><Send size={21}/></button>
      </form>
      <p id="composer-shortcuts" className="composer-shortcuts">Enter to send <span aria-hidden="true">·</span> Shift+Enter for a new line<span className="sr-only">. Ctrl+Enter also sends. Ctrl+Shift+Enter also inserts a new line.</span></p>
      {inputText.length>18000&&<p className={'composer-counter '+(inputText.length>20000?'text-error':'text-muted')}>{inputText.length>20000?'Message exceeds the 20,000 character limit':inputText.length.toLocaleString()+' / 20,000'}</p>}
    </div>
  </footer>);
}
