import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from 'react';
import {createPortal} from 'react-dom';

type Props={anchor:HTMLElement;close:()=>void;children:ReactNode;className:string;label:string;menu?:boolean;above?:boolean};
/** Portals escape scrolling/animated ancestors, while coordinates stay inside the chat. */
export default function FloatingLayer({anchor,close,children,className,label,menu=false,above=false}:Props){
 const popup=useRef<HTMLDivElement>(null),latest=useRef(close);latest.current=close;
 const [position,setPosition]=useState({left:0,top:0,maxWidth:1,maxHeight:1,ready:false});
 useLayoutEffect(()=>{
  const boundary=anchor.closest<HTMLElement>('.conversation-workspace');
  const update=()=>{
   const element=popup.current;if(!element||!anchor.isConnected){latest.current();return}
   const area=boundary?.getBoundingClientRect(),box=anchor.getBoundingClientRect();
   const left=Math.max(8,(area?.left||0)+8),right=Math.min(innerWidth-8,(area?.right||innerWidth)-8),top=Math.max(8,(area?.top||0)+8),bottom=Math.min(innerHeight-8,(area?.bottom||innerHeight)-8);
   const maxWidth=Math.max(1,right-left);element.style.maxWidth=maxWidth+'px';
   const width=Math.min(element.getBoundingClientRect().width,maxWidth),height=element.scrollHeight;
   const up=Math.max(0,box.top-top-8),down=Math.max(0,bottom-box.bottom-8);
   const useAbove=above?(height<=up||up>=down):!(height<=down||down>=up);
   const maxHeight=Math.max(1,Math.min(bottom-top,useAbove?up:down)),visibleHeight=Math.min(height,maxHeight);
   const desiredTop=useAbove?box.top-8-visibleHeight:box.bottom+8;
   setPosition({left:Math.max(left,Math.min(box.left,right-width)),top:Math.max(top,Math.min(desiredTop,bottom-visibleHeight)),maxWidth,maxHeight,ready:true});
  };
  update();const observer=new ResizeObserver(update);if(popup.current)observer.observe(popup.current);if(boundary)observer.observe(boundary);
  window.addEventListener('resize',update);return()=>{observer.disconnect();window.removeEventListener('resize',update)};
 },[anchor,above]);
 useEffect(()=>{
  if(!position.ready)return;
  const focus=()=>{
   const element=popup.current?.querySelector<HTMLElement>(menu?'button:not(:disabled)':'input:not(:disabled), button:not(:disabled), [tabindex="0"]');
   element?.focus({preventScroll:true});return !!element;
  };
  if(focus())return;
  // Lazy-loaded emoji content may not exist when the layer first becomes visible.
  const observer=new MutationObserver(()=>{if(focus())observer.disconnect()});
  if(popup.current)observer.observe(popup.current,{childList:true,subtree:true});
  return()=>observer.disconnect();
 },[menu,position.ready]);
 useEffect(()=>{
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target)&&!anchor.contains(event.target))latest.current()};
  const scroll=(event:Event)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target))latest.current()};
  const focusOutside=(event:FocusEvent)=>{if(event.target instanceof Node&&!popup.current?.contains(event.target)&&!anchor.contains(event.target))latest.current()};
  const key=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();event.stopPropagation();latest.current();anchor.focus()}
  };
  document.addEventListener('pointerdown',outside);document.addEventListener('scroll',scroll,true);document.addEventListener('keydown',key);document.addEventListener('focusin',focusOutside);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('scroll',scroll,true);document.removeEventListener('keydown',key);document.removeEventListener('focusin',focusOutside)};
 },[anchor]);
 return createPortal(<div ref={popup} className={'ui-floating-layer '+className} role={menu?'menu':'dialog'} aria-label={label} style={{position:'fixed',left:position.left,top:position.top,bottom:'auto',maxWidth:position.maxWidth,maxHeight:position.maxHeight,visibility:position.ready?'visible':'hidden'}} onKeyDown={event=>{
  if(!menu)return;const buttons=[...popup.current!.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')],index=buttons.indexOf(document.activeElement as HTMLButtonElement);
  const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:event.key==='ArrowDown'?(index+1)%buttons.length:event.key==='ArrowUp'?(index-1+buttons.length)%buttons.length:-1;
  if(next>=0){event.preventDefault();buttons[next]?.focus()}
  if(event.key==='Tab'){latest.current();anchor.focus()}
 }}>{children}</div>,document.body);
}
