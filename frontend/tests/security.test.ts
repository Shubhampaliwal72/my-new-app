import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PairingSession from '../src/features/security/PairingSession';
import { readableFingerprint } from '../src/features/security/api';
import { connectionForPeer } from '../src/features/security/connections';
import type { SecurityStatus } from '../src/features/security/api';
import { readGroup } from '../src/features/groups/types';

test('connection acceptance needs one click and keeps full comparison optional', () => {
  const fingerprint = '12345678'.repeat(8);
  assert.equal(readableFingerprint(fingerprint).replaceAll(' ', ''), fingerprint);
  const html = renderToStaticMarkup(React.createElement(PairingSession, { session: { id: fingerprint, comparison: fingerprint, fingerprint, state: 'compare', deviceId: 'device-v1-test', name: 'Unverified device', address: '192.0.2.2:8889', expiresAt: 1 }, candidates: [], action: () => {} }));
  assert.ok(html.includes(readableFingerprint(fingerprint)));
  assert.equal((html.match(/type="checkbox"/g) || []).length, 0);
  assert.match(html, /<details[^>]*><summary>Optional: compare connection fingerprints/);
  assert.doesNotMatch(html, /<details[^>]*open/);
  assert.match(html, />Accept connection<\/button>/);
  assert.ok(html.includes('Your local conversation history stays on this PC.'));
  assert.doesNotMatch(html, /Verified device|Confirm match|Conversation to link/);
});

test('chat enables sending only for saved non-revoked connections, not discovery or pending approval', () => {
  const peer = { id: '192.0.2.2:8889', deviceId: 'device-v1-test' };
  const status: SecurityStatus = { deviceId: 'me', fingerprint: '', contacts: [], sessions: [], candidates: [] };
  assert.equal(connectionForPeer(null, peer).connected, false);
  assert.equal(connectionForPeer(status, peer).connected, false);
  status.contacts.push({ deviceId: peer.deviceId, conversation: peer.id, address: peer.id, fingerprint: '', name: 'Peer', revoked: false });
  assert.equal(connectionForPeer(status, peer).connected, true);
  status.sessions.push({ id: 'impostor', state: 'compare', deviceId: 'different-key', address: peer.id, comparison: '', fingerprint: '', expiresAt: 1, name: 'Same name' });
  assert.equal(connectionForPeer(status, peer).connected, true, 'a request claiming an existing address must not interrupt the real saved connection');
  status.sessions.length = 0;
  status.sessions.push({ id: 'request', state: 'waiting', deviceId: peer.deviceId, address: peer.id, comparison: '', fingerprint: '', expiresAt: 1, name: 'Peer' });
  assert.equal(connectionForPeer(status, peer).connected, false);
  status.sessions[0].state = 'paired';
  assert.equal(connectionForPeer(status, peer).connected, true);
  status.contacts[0].revoked = true;
  assert.equal(connectionForPeer(status, peer).connected, false);
  status.sessions[0].state = 'failed';
  assert.equal(connectionForPeer(status, peer).session?.state, 'failed');
});
test('group parsing preserves secure membership and pending consent while old groups remain unverified', () => {
  const legacy = { id: 'a'.repeat(32), name: 'History', ownerId: '192.0.2.1:8889', selfId: '192.0.2.2:8889', createdAt: 1, members: [{ id: '192.0.2.1:8889', displayName: 'Owner' }, { id: '192.0.2.2:8889', displayName: 'Me' }] };
  assert.equal(readGroup(legacy)?.securityVersion, 0);
  const secured = readGroup({ ...legacy, securityVersion: 1, pendingApproval: true, members: legacy.members.map(member => ({ ...member, deviceId: 'device-v1-' + member.id })) });
  assert.equal(secured?.securityVersion, 1); assert.equal(secured?.pendingApproval, true); assert.ok(secured?.members[0].deviceId);
});
