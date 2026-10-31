import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PairingSession from '../src/features/security/PairingSession';
import { readableFingerprint } from '../src/features/security/api';
import { readGroup } from '../src/features/groups/types';

test('pairing shows the entire fingerprint and requires separate comparison and history-link consent', () => {
  const fingerprint = '12345678'.repeat(8);
  assert.equal(readableFingerprint(fingerprint).replaceAll(' ', ''), fingerprint);
  const html = renderToStaticMarkup(React.createElement(PairingSession, { session: { id: fingerprint, comparison: fingerprint, fingerprint, state: 'compare', deviceId: 'device-v1-test', name: 'Unverified device', address: '192.0.2.2:8889', expiresAt: 1 }, candidates: [], action: () => {} }));
  assert.ok(html.includes(readableFingerprint(fingerprint)));
  assert.equal((html.match(/type="checkbox"/g) || []).length, 2);
  assert.match(html, /disabled=""[^>]*>Confirm match/);
  assert.ok(html.includes('Old messages remain historical records.'));
});
test('group parsing preserves secure membership and pending consent while old groups remain unverified', () => {
  const legacy = { id: 'a'.repeat(32), name: 'History', ownerId: '192.0.2.1:8889', selfId: '192.0.2.2:8889', createdAt: 1, members: [{ id: '192.0.2.1:8889', displayName: 'Owner' }, { id: '192.0.2.2:8889', displayName: 'Me' }] };
  assert.equal(readGroup(legacy)?.securityVersion, 0);
  const secured = readGroup({ ...legacy, securityVersion: 1, pendingApproval: true, members: legacy.members.map(member => ({ ...member, deviceId: 'device-v1-' + member.id })) });
  assert.equal(secured?.securityVersion, 1); assert.equal(secured?.pendingApproval, true); assert.ok(secured?.members[0].deviceId);
});
