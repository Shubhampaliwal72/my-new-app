import assert from 'node:assert/strict';
import test from 'node:test';
import { mergeMessage } from '../src/features/messaging/messages';
import { mergeGroupMessage, readGroupMessage } from '../src/features/groups/types';
import { readMessage } from '../src/types/guards';

const direct = (extra:Record<string,unknown>={})=>readMessage({id:'reaction-message',from:'peer',to:'me',body:'hello',timestamp:1,outgoing:false,status:'READ',...extra});

test('reaction views accept only bounded unique known emoji counts',()=>{
  const parsed=direct({reactions:[{emoji:'👍',count:2,reactedByMe:true},{emoji:'👽',count:7,reactedByMe:false},{emoji:'👍',count:9,reactedByMe:false},{emoji:'❤️',count:0,reactedByMe:false}]});
  assert.deepEqual(parsed?.reactions,[{emoji:'👍',count:2,reactedByMe:true}]);
  assert.equal(parsed?.reactionEligible,undefined);
});

test('late direct and group message events without reaction metadata preserve refreshed reaction state',()=>{
  const old=direct({reactions:[{emoji:'❤️',count:1,reactedByMe:true}],reactionEligible:true})!;
  const merged=mergeMessage([old],direct()!)[0];
  assert.deepEqual(merged.reactions,old.reactions);
  assert.equal(merged.reactionEligible,true);

  const group={id:'group-message',groupId:'a'.repeat(32),senderId:'device',senderName:'Peer',body:'hello',timestamp:1,outgoing:false,status:'DELIVERED',deliveries:{}};
  const current=readGroupMessage({...group,reactions:[{emoji:'🎉',count:2,reactedByMe:false}],reactionEligible:true})!;
  const delayed=readGroupMessage(group)!;
  const groupMerged=mergeGroupMessage([current],delayed)[0];
  assert.deepEqual(groupMerged.reactions,current.reactions);
  assert.equal(groupMerged.reactionEligible,true);
});
