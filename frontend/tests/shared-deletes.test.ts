import assert from 'node:assert/strict';
import test from 'node:test';
import {readMessage,readSharedDelete} from '../src/types/guards';
import type {Message,SharedMessageDelete} from '../src/types/messenger';
import {latestSharedDelete} from '../src/features/messaging/sharedEdits';
import {mergeMessage} from '../src/features/messaging/messages';
import {mergeGroupMessage,type GroupMessage} from '../src/features/groups/types';

const view=(state:SharedMessageDelete['state']='pending',terminal=true):SharedMessageDelete=>({original:'a'.repeat(64),eligible:false,terminal,state,confirmed:state==='confirmed'?1:0,intended:1,excluded:0});
const base:Message={id:'message-1',historyInstance:'a'.repeat(32)+'-1',body:'original words',from:'me',to:'peer',timestamp:1,outgoing:true,status:'DELIVERED'};

test('withdrawal view parser rejects malformed identity and impossible counts',()=>{
 assert.equal(readSharedDelete(view())?.terminal,true);
 assert.equal(readSharedDelete({...view('paused'),outcome:'unsupported'})?.outcome,'unsupported');
 assert.equal(readSharedDelete({...view(),original:'bad'}),undefined);
 assert.equal(readSharedDelete({...view(),confirmed:2}),undefined);
 assert.equal(readMessage({...base,sharedDelete:view()})?.sharedDelete?.state,'pending');
});

test('terminal withdrawal dominates late message events and newer occurrences stay distinct',()=>{
 const withdrawn=mergeMessage([base],{...base,body:'',sharedDelete:view()})[0];
 assert.equal(withdrawn.body,'');assert.equal(withdrawn.sharedDelete?.terminal,true);
 const stale=mergeMessage([withdrawn],base)[0];
 assert.equal(stale.body,'');assert.equal(stale.sharedDelete?.terminal,true);
 const nextOccurrence={...base,historyInstance:'b'.repeat(32)+'-2',timestamp:2,body:'new occurrence'};
 const both=mergeMessage([withdrawn],nextOccurrence);
 assert.equal(both.length,2);assert.equal(both[1].body,'new occurrence');
 assert.equal(latestSharedDelete({...view('confirmed'),confirmed:1},view('pending'))?.state,'confirmed');
});

test('group withdrawal remains terminal across stale history merges',()=>{
 const row:GroupMessage={id:'group-message',groupId:'group',senderId:'me',senderName:'Me',body:'message',timestamp:1,outgoing:true,read:true,status:'DELIVERED',deliveries:{peer:'DELIVERED'}};
 const terminal=mergeGroupMessage([row],{...row,body:'',sharedDelete:view()})[0];
 const stale=mergeGroupMessage([terminal],row)[0];
 assert.equal(stale.body,'');assert.equal(stale.sharedDelete?.terminal,true);
});
