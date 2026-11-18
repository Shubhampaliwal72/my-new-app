import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ReplyQuote from '../src/features/messaging/ReplyQuote';
import MessageBubble from '../src/features/messaging/MessageBubble';
import GroupWorkspace from '../src/features/groups/GroupWorkspace';
import type {Group, GroupMessage} from '../src/features/groups/types';
import type {Message} from '../src/types/messenger';

const group:Group={id:'a'.repeat(32),name:'Team',selfId:'me',ownerId:'me',createdAt:1,members:[{id:'me',displayName:'Me'}],unread:0,invitations:{},securityVersion:1};
const message=(index:number):GroupMessage=>({id:'message-'+index,groupId:group.id,senderId:'me',senderName:'Me',body:'Content '+index,timestamp:index+1,outgoing:true,read:true,status:'DELIVERED',deliveries:{}});
const renderGroup=(messages:GroupMessage[],focusedMessageId?:string)=>renderToStaticMarkup(React.createElement(GroupWorkspace,{group,messages,focusedMessageId,isLight:false,reload:()=>{},onSearch:()=>{},members:()=>{},send:async()=>{}}));

test('quote navigation is a native button with safe text and an explicit unavailable state',()=>{
 const available=renderToStaticMarkup(React.createElement(ReplyQuote,{original:{name:'<Member>',preview:'<script>not markup</script>'},onJump:()=>{}}));
 assert.match(available,/<button type="button" class="reply-quote" aria-label="Open original message"/);
 assert.doesNotMatch(available,/disabled|<script>/);assert.match(available,/&lt;Member&gt;/);
 for(const props of [{},{onJump:()=>{}},{original:{name:'Member',preview:'Content'}}]){
  const html=renderToStaticMarkup(React.createElement(ReplyQuote,props));
  assert.match(html,/disabled=""/);
 }
 const missing=renderToStaticMarkup(React.createElement(ReplyQuote,{onJump:()=>{}}));
 assert.match(missing,/Original message unavailable/);assert.match(missing,/removed from this device/);
});

test('group quotes resolve older originals within this group and never revive deleted or foreign content',()=>{
 const history=Array.from({length:140},(_,index)=>message(index));
 history[139]={...history[139],replyToMessageId:history[0].id};
 const original={...history[0],localEdit:{body:'Retained local correction',revision:1,editedAt:1}};
 let html=renderGroup([original,...history.slice(1)]);
 assert.match(html,/Retained local correction/);assert.match(html,/aria-label="Open original message"/);
 assert.doesNotMatch(html,/class="reply-quote" disabled|data-group-message="message-0"/);
 const file={id:'b'.repeat(32),name:'Original attachment.txt',size:0,type:'text/plain',sha256:'c'.repeat(64)};
 html=renderGroup([{...original,fileAttachment:file},...history.slice(1)]);
 assert.match(html,/Original attachment.txt/);
 for(const unavailable of [{...original,deletedAt:1},{...original,groupId:'d'.repeat(32)}]){
  html=renderGroup([unavailable,...history.slice(1)]);
  assert.match(html,/class="reply-quote" disabled=""/);assert.match(html,/Original message unavailable/);
  assert.doesNotMatch(html,/Retained local correction/);
 }
 html=renderGroup([original,...history.slice(1)],original.id);
 assert.match(html,/data-search-match="true" data-group-message="message-0"/);
 assert.match(html,/Return to latest messages/);assert.doesNotMatch(html,/data-group-message="message-139"/);
});

test('direct reply quotes keep the same original action and attachment preview',()=>{
 const original:Message={id:'original',from:'Peer',to:'peer',body:'Original body',timestamp:1,outgoing:false,status:'DELIVERED',fileAttachment:{id:'a'.repeat(32),name:'Direct attachment.txt',size:0,type:'text/plain',sha256:'b'.repeat(64)}};
 const reply={...original,id:'reply',fileAttachment:undefined,body:'Reply content',replyToMessageId:original.id};
 const props={msg:reply,reply:original,onJump:()=>{},selectedPeerId:'peer',handleCancelMessage:()=>{},handleRetryMessage:()=>{},handleDeleteMessage:()=>{}};
 const html=renderToStaticMarkup(React.createElement(MessageBubble,props));
 assert.match(html,/Direct attachment.txt/);assert.match(html,/aria-label="Open original message"/);assert.doesNotMatch(html,/class="reply-quote" disabled/);
 const missing=renderToStaticMarkup(React.createElement(MessageBubble,{...props,reply:undefined}));
 assert.match(missing,/class="reply-quote" disabled=""/);assert.doesNotMatch(missing,/Direct attachment.txt/);
});
