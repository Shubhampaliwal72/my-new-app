import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import ClearChatDialog from '../src/features/messaging/ClearChatDialog';
import MessageBubble from '../src/features/messaging/MessageBubble';
import {readMessage} from '../src/types/guards';

test('clear controls are excluded at the message boundary while text saying clear is retained',()=>{
 const message={id:'clear-id',body:'clear',from:'me',to:'peer',outgoing:true,timestamp:1,status:'SENDING'};
 assert.equal(readMessage({...message,type:'CLEAR_CHAT'}),null);
 assert.equal(readMessage({...message,type:'text'})?.body,'clear');
 const html=renderToStaticMarkup(React.createElement(MessageBubble,{msg:{...message,status:'SENDING',type:'CLEAR_CHAT'},isLight:true,selectedPeerId:'peer',handleCancelMessage:()=>{},handleRetryMessage:()=>{},handleDeleteMessage:()=>{}}));
 assert.equal(html,'');
});

test('clear dialog defaults to local-only scope and explains both-device delivery',()=>{
 const html=renderToStaticMarkup(React.createElement(ClearChatDialog,{isLight:true,selectedPeer:{id:'peer',displayName:'Alice',ipAddress:'192.0.2.2',tcpPort:8889,status:'ONLINE',lastSeenEpochMs:0},setIsClearChatModalOpen:()=>{},handleConfirmClearChat:async()=>{}}));
 assert.match(html,/role="dialog"/);
 assert.match(html,/checked="" value="me"|value="me" checked=""/);
 assert.match(html,/Clear for me/);
 assert.match(html,/when connected/);
 assert.doesNotMatch(html,/8889/);
});
