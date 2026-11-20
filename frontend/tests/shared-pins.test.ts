import assert from 'node:assert/strict';
import test from 'node:test';
import { readMessage, readSharedPin } from '../src/types/guards';
import { mergeMessage } from '../src/features/messaging/messages';
import { mergeGroupMessage, readGroupMessage } from '../src/features/groups/types';

test('shared pin metadata validates bounded counts and consistent state',()=>{
 assert.deepEqual(readSharedPin({pinned:true,pinnedByMe:true,count:2,state:'pending',confirmed:1,intended:3}),{pinned:true,pinnedByMe:true,count:2,state:'pending',confirmed:1,intended:3});
 for(const invalid of [{pinned:true,pinnedByMe:false,count:0,state:'none',confirmed:0,intended:0},{pinned:false,pinnedByMe:true,count:1,state:'received',confirmed:0,intended:0},{pinned:true,pinnedByMe:false,count:33,state:'confirmed',confirmed:1,intended:1},{pinned:true,pinnedByMe:false,count:1.5,state:'confirmed',confirmed:1,intended:1},{pinned:true,pinnedByMe:false,count:1,state:'confirmed',confirmed:2,intended:1}])assert.equal(readSharedPin(invalid),undefined);
});

test('direct and group merges preserve pin state when delayed ordinary message events arrive',()=>{
 const direct=(extra:Record<string,unknown>={})=>readMessage({id:'pin-message',from:'peer',to:'me',body:'hello',timestamp:1,outgoing:false,status:'READ',...extra});
 const current=direct({sharedPin:{pinned:true,pinnedByMe:true,count:1,state:'pending',confirmed:0,intended:1},pinEligible:true})!;
 const merged=mergeMessage([current],direct()!)[0];
 assert.deepEqual(merged.sharedPin,current.sharedPin);assert.equal(merged.pinEligible,true);

 const group={id:'group-message',groupId:'a'.repeat(32),senderId:'device',senderName:'Peer',body:'hello',timestamp:1,outgoing:false,status:'DELIVERED',deliveries:{}};
 const pinned=readGroupMessage({...group,sharedPin:{pinned:true,pinnedByMe:false,count:1,state:'received',confirmed:0,intended:0}})!;
 const delayed=readGroupMessage(group)!;
 assert.deepEqual(mergeGroupMessage([pinned],delayed)[0].sharedPin,pinned.sharedPin);
});
