import assert from 'node:assert/strict';
import test from 'node:test';
import {canEditLocally,messageText} from '../src/features/messaging/localMessages';
import {mergeHistory,mergeMessage} from '../src/features/messaging/messages';
import {mergeGroupMessage,readGroupMessage,type GroupMessage} from '../src/features/groups/types';
import {readLocalEdit,readMessage} from '../src/types/guards';
import type {Message} from '../src/types/messenger';

const original:Message={id:'one',body:'Original sent text',from:'me',to:'peer',timestamp:1,outgoing:true,status:'DELIVERED'};
test('local edit overrides display and survives stale history without replacing the original body',()=>{
 const edited={...original,localEdit:{body:'Local correction',revision:2,editedAt:2}};
 for(const incoming of [original,{...original,localEdit:{body:'Old correction',revision:1,editedAt:1}}]){
  const message=mergeHistory([edited],[incoming])[0];assert.equal(messageText(message),'Local correction');assert.equal(message.body,original.body);
 }
 const restored=mergeMessage([edited],{...original,localEdit:{body:original.body,revision:3,editedAt:3}})[0];assert.equal(messageText(restored),original.body);assert.equal(restored.localEdit?.revision,3);
});
test('local editing is restricted to own delivered text and local metadata is validated',()=>{
 assert.equal(canEditLocally(original),true);
 for(const patch of [{outgoing:false},{status:'SENDING'},{status:'FAILED'},{fileAttachment:{}},{deletedAt:1}])assert.equal(canEditLocally({...original,...patch}),false);
 assert.equal(readLocalEdit({body:'local',revision:-1,editedAt:1}),undefined);
 assert.equal(readLocalEdit({body:'local',revision:1.2,editedAt:1}),undefined);
 assert.equal(readMessage({...original,localEdit:{body:'local',revision:1,editedAt:1}})?.localEdit?.body,'local');
});
test('group local tombstones and edit revisions survive history merges without changing delivery state',()=>{
 const raw:GroupMessage={id:'g',groupId:'group',senderId:'me',senderName:'You',body:'original',timestamp:1,outgoing:true,read:true,status:'DELIVERED',deliveries:{peer:'DELIVERED'}};
 const edited={...raw,localEdit:{body:'local',revision:2,editedAt:2}};
 assert.equal(messageText(mergeGroupMessage([edited],raw)[0]),'local');
 const removed=mergeGroupMessage([{...edited,deletedAt:3,body:''}],raw)[0];assert.equal(removed.deletedAt,3);assert.equal(removed.body,'');assert.equal(removed.status,'DELIVERED');
 assert.equal(readGroupMessage({...raw,deletedAt:3})?.deletedAt,3);
});
