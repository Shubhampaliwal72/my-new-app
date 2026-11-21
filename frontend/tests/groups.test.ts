import assert from 'node:assert/strict';
import test from 'node:test';
import { groupStateLabel, readGroup, readGroupMessage, mergeGroupMessage } from '../src/features/groups/types';
import { tooltipPosition } from '../src/components/ui/tooltipPosition';
import { readSocketEvent } from '../src/services/socketEvents';

const group = { id: 'a'.repeat(32), name: 'Team', selfId: 'me', ownerId: 'me', createdAt: 1, members: [{ id: 'me', displayName: 'Me' }, { id: 'peer', displayName: 'Peer' }], unread: 1, invitations: { peer: 'DELIVERED' } };
test('groups validate membership and keep group events separate from direct messages', () => {
  assert.equal(readGroup(group)?.members.length, 2);
  assert.equal(readGroup({ ...group, selfId: 'outsider' }), null);
  assert.equal(readGroup({ ...group, members: [group.members[0], group.members[0]] }), null);
  assert.equal(readGroup({ ...group, members: 'invalid' }), null);
  assert.deepEqual(readSocketEvent('groups', { groupId: group.id }), { groupId: group.id });
  assert.equal(readSocketEvent('groups', { groupId: 'invalid' }), null);
});
test('group message merges retain independent delivery acknowledgements and stable IDs', () => {
  const message = readGroupMessage({ id: 'message', groupId: group.id, senderId: 'me', senderName: 'Me', body: 'Hello', timestamp: 1, outgoing: true, read: true, status: 'DELIVERED', deliveries: { peer: 'DELIVERED' } })!;
  const merged = mergeGroupMessage([message], { ...message, status: 'SENDING', deliveries: { peer: 'SENDING' } });
  assert.equal(merged.length, 1); assert.equal(merged[0].status, 'DELIVERED'); assert.equal(merged[0].deliveries.peer, 'DELIVERED');
  assert.equal(readGroupMessage({ ...message, outgoing: 'yes' }), null);
});
test('announcement message kind is recognized only with bounded text and no attachment',()=>{
 const announcement=readGroupMessage({id:'notice-1',groupId:group.id,senderId:'me',senderName:'Me',body:'Studio closes at five',timestamp:1,outgoing:true,read:true,status:'SENDING',kind:'announcement'});
 assert.equal(announcement?.kind,'announcement');
 assert.equal(readGroupMessage({...announcement,body:'x'.repeat(2001)}),null);
 assert.equal(readGroupMessage({...announcement,kind:'unknown'}),null);
 assert.equal(readGroupMessage({...announcement,fileAttachment:{id:'file',name:'x',size:1}}),null);
});
test('group management views retain inactive history and validate revisions and owner membership',()=>{
 const one={...group,revision:2,state:'removed',selfId:'peer',members:[group.members[0]]};
 assert.equal(readGroup(one)?.state,'removed');
 assert.equal(readGroup({...one,state:'active'}),null);
 assert.equal(readGroup({...one,state:'closed'})?.members.length,1);
 assert.equal(readGroup({...one,revision:-1}),null);
 assert.equal(readGroup({...one,revision:Number.MAX_SAFE_INTEGER+1}),null);
 assert.equal(readGroup({...one,state:'invented'}),null);
 assert.equal(readGroup({...one,ownerId:'outsider'}),null);
});
test('group views parse pending ownership transfers and acknowledgement state',()=>{
 const pending={...group,pendingTransfer:{previousOwnerId:'owner',successorId:'me',revision:3},transferAcceptancePending:true};
 assert.deepEqual(readGroup(pending)?.pendingTransfer,pending.pendingTransfer);
 assert.equal(readGroup(pending)?.transferAcceptancePending,true);
 assert.equal(readGroup({...group,pendingTransfer:{previousOwnerId:'owner',successorId:'me',revision:-1}})?.pendingTransfer,undefined);
});
test('expired invitations remain visible with their expiry and clear recovery guidance',()=>{
 const expired={...group,state:'expired',pendingApproval:true,invitationExpiresAt:1_800_000_000_000};
 const parsed=readGroup(expired);
 assert.equal(parsed?.state,'expired');
 assert.equal(parsed?.invitationExpiresAt,expired.invitationExpiresAt);
 assert.equal(groupStateLabel(parsed!), 'Invitation expired');
 assert.equal(readGroup({...expired,invitationExpiresAt:-1})?.invitationExpiresAt,undefined);
});
test('tooltips prefer the right, flip left at the right edge, and use vertical space when needed', () => {
  const box = { width: 120, height: 30 }, viewport = { width: 600, height: 400 };
  const anchor = { left: 10, right: 50, top: 100, bottom: 140, width: 40, height: 40 };
  assert.equal(tooltipPosition(anchor, box, viewport).side, 'right');
  assert.equal(tooltipPosition({ ...anchor, left: 550, right: 590 }, box, viewport).side, 'left');
  assert.equal(tooltipPosition({ ...anchor, top: 0, bottom: 40 }, box, viewport).side, 'right');
  assert.equal(tooltipPosition({ left: 30, right: 570, top: 100, bottom: 140, width: 540, height: 40 }, box, viewport).side, 'bottom');
  for (const position of [tooltipPosition(anchor, box, viewport), tooltipPosition({ ...anchor, left: 550, right: 590 }, box, viewport)]) { assert.ok(position.left >= 8 && position.left + box.width <= viewport.width - 8); assert.ok(position.top >= 8 && position.top + box.height <= viewport.height - 8); }
});

test('header and composer tooltips respect vertical preferences and flip at viewport edges', () => {
  const box = { width: 180, height: 36 }, viewport = { width: 600, height: 400 };
  const anchor = { left: 260, right: 300, top: 150, bottom: 190, width: 40, height: 40 };
  const below = tooltipPosition(anchor, box, viewport, 'bottom');
  assert.equal(below.side, 'bottom'); assert.ok(below.top >= anchor.bottom + 10);
  const above = tooltipPosition(anchor, box, viewport, 'top');
  assert.equal(above.side, 'top'); assert.ok(above.top + box.height <= anchor.top - 10);
  assert.equal(tooltipPosition({ ...anchor, top: 350, bottom: 390 }, box, viewport, 'bottom').side, 'top');
  assert.equal(tooltipPosition({ ...anchor, top: 0, bottom: 40 }, box, viewport, 'top').side, 'bottom');
  const atEdge = tooltipPosition({ ...anchor, left: 0, right: 40 }, box, viewport, 'bottom');
  assert.equal(atEdge.side, 'bottom'); assert.ok(atEdge.left >= 8);
});
