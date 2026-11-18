import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {readSharedEdit} from '../src/types/guards';
import type {Message,SharedMessageEdit} from '../src/types/messenger';
import {latestSharedEdit,sharedText,sharedEditLabel} from '../src/features/messaging/sharedEdits';
import {messageText} from '../src/features/messaging/localMessages';
import {mergeMessage} from '../src/features/messaging/messages';
import {mergeGroupMessage,type GroupMessage} from '../src/features/groups/types';
import SharedEditStatus from '../src/features/messaging/SharedEditStatus';

const shared=(revision='0',body='Original'):SharedMessageEdit=>({original:'a'.repeat(64),revision,body,eligible:true,editedAt:revision==='0'?0:123,confirmed:0,intended:1,excluded:0,state:revision==='0'?'original':'pending'});
const original:Message={id:'original',body:'Original',from:'me',to:'peer',timestamp:1,outgoing:true,status:'DELIVERED',sharedEdit:shared()};

test('shared views validate exact decimal revisions and safe counts',()=>{
 assert.equal(readSharedEdit(shared())?.revision,'0');
 assert.equal(readSharedEdit(shared('9007199254740993'))?.revision,'9007199254740993');
 for(const revision of ['01','-1','1.1','18446744073709551616'])assert.equal(readSharedEdit(shared(revision)),undefined);
 assert.equal(readSharedEdit({...shared(),confirmed:2,intended:1}),undefined);
 assert.equal(readSharedEdit({...shared(),original:'unverified'}),undefined);
});
test('author text never broadcasts private corrections and stale snapshots cannot regress it',()=>{
 const m={...original,localEdit:{body:'Private',revision:1,editedAt:1},sharedEdit:shared('9007199254740993','Shared')};
 assert.equal(messageText(m),'Private');assert.equal(sharedText(m),'Shared');
 const newer=mergeMessage([m],{...original,sharedEdit:shared('9007199254740994','New shared')})[0];
 assert.equal(messageText(newer),'Private');assert.equal(sharedText(newer),'New shared');
 assert.equal(sharedText(mergeMessage([newer],original)[0]),'New shared');
 const removed=mergeMessage([newer],{...original,deletedAt:42,body:''})[0];
 assert.equal(removed.sharedEdit,undefined);assert.equal(messageText(removed),'');
 assert.equal(mergeMessage([removed],newer)[0].sharedEdit,undefined);
});
test('group read model retains high shared revision, private edit, original position and tombstones',()=>{
 const m:GroupMessage={id:'g-original',groupId:'g',senderId:'me',senderName:'Me',body:'Original',timestamp:1,outgoing:true,read:true,status:'DELIVERED',deliveries:{peer:'DELIVERED'},localEdit:{body:'Private',revision:1,editedAt:1},sharedEdit:shared('3','Newest')};
 const merged=mergeGroupMessage([m],{...m,sharedEdit:shared('2','Stale'),localEdit:undefined})[0];
 assert.equal(messageText(merged),'Private');assert.equal(sharedText(merged),'Newest');assert.equal(merged.timestamp,1);
 assert.equal(mergeGroupMessage([merged],{...m,deletedAt:2})[0].sharedEdit,undefined);
});
test('confirmation and labels belong to the exact latest shared revision',()=>{
 const confirmed={...shared('1','First'),state:'confirmed' as const,confirmed:1};
 assert.equal(latestSharedEdit(confirmed,shared('2','Second'))?.state,'pending');
 assert.equal(latestSharedEdit(confirmed,shared('1','First'))?.confirmed,1);
 assert.equal(latestSharedEdit({...shared('2'),state:'paused'},shared('2'))?.state,'paused');
 assert.match(sharedEditLabel({...shared('2'),state:'paused'}),/Paused 0\/1/);
 const html=renderToStaticMarkup(React.createElement(SharedEditStatus,{edit:confirmed}));
 assert.match(html,/Confirmed 1\/1/);assert.match(html,/does not mean read/);
 assert.equal(renderToStaticMarkup(React.createElement(SharedEditStatus,{edit:shared()})),'');
});
