import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import MessengerPage from '../src/app/MessengerPage';
import MessageBubble from '../src/features/messaging/MessageBubble';
import MessageComposer from '../src/features/messaging/MessageComposer';
import type {Message} from '../src/types/messenger';

test('initial application shows simplified navigation without technical port labels',()=>{
  const html=renderToStaticMarkup(React.createElement(MessengerPage));
  assert.match(html,/Lymora LAN/);assert.match(html,/Chats/);assert.match(html,/Network/);
  assert.doesNotMatch(html,/LAN Broadcast|Port 8889|Shared Files|Topology/);
});

test('composer Send control depends on input, independently of pending message bubbles',()=>{
  const props:Parameters<typeof MessageComposer>[0]={isLight:false,replyTo:null,cancelReply:()=>{},sendErrorNotice:null,
    selectedPeer:{id:'peer',displayName:'Peer',ipAddress:'192.0.2.2',tcpPort:8889,status:'ONLINE',lastSeenEpochMs:0},
    peers:[],handleRunPeerDiagnostic:async()=>{},setSendErrorNotice:()=>{},handleSendMessage:()=>{},
    textareaRef:{current:null},inputText:'Another message',handleTextareaChange:()=>{},changeInputText:()=>{},handleSendFile:async()=>true,fileUploadName:'',fileError:'',
  };
  const html=renderToStaticMarkup(React.createElement(MessageComposer,props));
  assert.match(html,/aria-label="Send message"/);
  assert.doesNotMatch(html,/Cancel sending message/);
  assert.doesNotMatch(html,/disabled=""/);
});

for(const isLight of [false,true])test(`actual message bubble renders status and retry controls in ${isLight?'light':'dark'} theme`,()=>{
  const message:Message={id:'stable-id',from:'me',to:'peer',body:'Hello <LAN>',timestamp:1,outgoing:true,status:'FAILED'};
  let retried:Message|undefined,deleted='';
  const props={msg:message,selectedPeerId:'peer',handleCancelMessage:()=>{},handleRetryMessage:(_peer:string,msg:Message)=>{retried=msg;},handleDeleteMessage:(_peer:string,id:string)=>{deleted=id;}};
  const html=renderToStaticMarkup(React.createElement('div',{'data-theme':isLight?'light':'dark'},React.createElement(MessageBubble,props)));
  assert.match(html,/Not delivered/);assert.match(html,/>\s*Retry\s*</);assert.match(html,/>\s*Delete\s*</);
  assert.match(html,/Hello &lt;LAN&gt;/);
  // Invoke the real button callbacks from the component's element tree.
  function visit(node:React.ReactNode){if(!React.isValidElement(node))return;const p=node.props as {children?:React.ReactNode;onClick?:()=>void};
    if(p.children==='Retry')p.onClick?.();if(p.children==='Delete')p.onClick?.();React.Children.forEach(p.children,visit);}
  visit(MessageBubble(props));assert.equal(retried?.id,'stable-id');assert.equal(deleted,'stable-id');
  const sending=renderToStaticMarkup(React.createElement(MessageBubble,{...props,msg:{...message,status:'SENDING'}}));
  assert.match(sending,/Cancel message/);assert.doesNotMatch(sending,/Not delivered/);
  const read=renderToStaticMarkup(React.createElement(MessageBubble,{...props,msg:{...message,status:'READ'}}));
  assert.match(read,/aria-label="Read"/);assert.doesNotMatch(read,/Cancel message/);
});
