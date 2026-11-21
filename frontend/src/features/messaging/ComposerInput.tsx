import FloatingLayer from '../../components/ui/FloatingLayer';
import {lazy,Suspense,useId,useLayoutEffect,useRef,useState,type FormEvent,type RefObject} from 'react';
import {Plus,Send,Smile,Reply,X,FileUp,Folder} from 'lucide-react';
import {composerKeyboard} from './composerKeyboard';
import {folderFromFiles} from './fileQueue';
import {useAttachmentQueue} from './FileDropZone';

const EmojiPickerPanel=lazy(()=>import('./EmojiPickerPanel'));
type Props={isLight:boolean;value:string;change:(value:string)=>void;submit:(event:FormEvent)=>void;inputRef:RefObject<HTMLTextAreaElement|null>;label?:string;sendLabel?:string;maxLength?:number;reply?:{name:string;body:string};cancelReply?:()=>void};

/** Shared direct/group input: one keyboard, emoji, attachment and styling implementation. */
export default function ComposerInput({isLight,value,change,submit,inputRef,label='Message',sendLabel='Send message',maxLength=20000,reply,cancelReply}:Props){
 const [emojiOpen,setEmojiOpen]=useState(false),[attachOpen,setAttachOpen]=useState(false);
 const queue=useAttachmentQueue(),emojiButton=useRef<HTMLButtonElement>(null),attachButton=useRef<HTMLButtonElement>(null),files=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null),shortcutId=useId();
 useLayoutEffect(()=>{const field=inputRef.current;if(field){field.style.height='auto';field.style.height=Math.min(field.scrollHeight,128)+'px'}},[value,inputRef]);
 const insertEmoji=(emoji:string)=>{
  const start=inputRef.current?.selectionStart??value.length,end=inputRef.current?.selectionEnd??start;
  change(value.slice(0,start)+emoji+value.slice(end));setEmojiOpen(false);
  requestAnimationFrame(()=>{inputRef.current?.focus();inputRef.current?.setSelectionRange(start+emoji.length,start+emoji.length)});
 };
 return <div className="message-composer-wrap">
  {reply&&<aside className="reply-composer" aria-label="Reply preview"><Reply size={18}/><div><strong>Reply to {reply.name}</strong><p>{reply.body.slice(0,180)}</p></div><button type="button" className="ui-icon-button" aria-label="Cancel reply" onClick={cancelReply}><X size={16}/></button></aside>}
  <form onSubmit={submit} className="message-composer-bar">
   <input ref={files} type="file" multiple hidden aria-label="Choose files" onChange={event=>{const selected=Array.from(event.target.files||[]);event.target.value='';if(selected.length)queue.add(selected)}}/>
   <input ref={folder} type="file" multiple hidden {...{webkitdirectory:''}} aria-label="Choose folder" onChange={event=>{const selected=Array.from(event.target.files||[]);event.target.value='';if(selected.length)queue.add([folderFromFiles(selected)])}}/>
   <div className="composer-tools-popovers">
    <div className="composer-emoji-anchor"><button type="button" ref={attachButton} className="composer-tool" aria-label="Attach a file" data-tooltip={queue.disabled?'Choose a conversation to send files':'Add files or a folder'} data-tooltip-side="top" disabled={queue.disabled||queue.busy} aria-expanded={attachOpen} onClick={()=>{setAttachOpen(!attachOpen);setEmojiOpen(false)}}><Plus size={20}/></button>{attachOpen&&attachButton.current&&<FloatingLayer anchor={attachButton.current} close={()=>setAttachOpen(false)} above menu className="composer-attachment-menu" label="Attachment options"><button type="button" className="ui-button" role="menuitem" onClick={()=>{setAttachOpen(false);files.current?.click()}}><FileUp size={17}/>Files</button><button type="button" className="ui-button" role="menuitem" onClick={()=>{setAttachOpen(false);folder.current?.click()}}><Folder size={17}/>Folder</button></FloatingLayer>}</div>
    <div className="composer-emoji-anchor"><button type="button" ref={emojiButton} className="composer-tool" aria-label="Choose emoji" data-tooltip="Choose emoji" data-tooltip-side="top" aria-expanded={emojiOpen} onClick={()=>{setEmojiOpen(!emojiOpen);setAttachOpen(false)}}><Smile size={20}/></button>{emojiOpen&&emojiButton.current&&<FloatingLayer anchor={emojiButton.current} close={()=>setEmojiOpen(false)} above className="composer-emoji-popup" label="Emoji picker"><Suspense fallback={<div className="composer-emoji-loading">Loading emoji…</div>}><EmojiPickerPanel isLight={isLight} onPick={insertEmoji}/></Suspense></FloatingLayer>}</div>
   </div>
   <div className="composer-input-shell"><textarea ref={inputRef} rows={1} value={value} maxLength={maxLength} onChange={event=>change(event.target.value)} aria-label={label} placeholder="Write a message..." className="composer-textarea" aria-describedby={shortcutId} onKeyDown={event=>composerKeyboard(event,value,change,submit)}/><span id={shortcutId} className="composer-inline-hint">Enter to send | Shift+Enter for a new line<span className="sr-only">. Ctrl+Enter also sends. Ctrl+Shift+Enter also inserts a new line.</span></span></div>
   <button type="submit" disabled={!value.trim()||value.length>maxLength} aria-label={sendLabel} data-tooltip="Send message (Enter or Ctrl+Enter)" data-tooltip-side="top" className="composer-send"><Send size={19}/></button>
  </form>
  {value.length>Math.max(0,maxLength-200)&&<p className={'composer-counter '+(value.length>maxLength?'text-error':'text-muted')}>{value.length>maxLength?`Message exceeds the ${maxLength.toLocaleString()} character limit`:`${value.length.toLocaleString()} / ${maxLength.toLocaleString()}`}</p>}
 </div>;
}
