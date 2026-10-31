import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DevicePrivacyContent } from '../src/features/security/SecurityCenter';
import type { SecurityStatus } from '../src/features/security/api';
import { readGroup } from '../src/features/groups/types';

const render = (status: SecurityStatus, confirm = '') => renderToStaticMarkup(React.createElement(DevicePrivacyContent, { status, confirm, busy: false, setConfirm: () => {}, action: () => {} }));

test('device privacy explains direct encrypted messaging without approval controls', () => {
  const html = render({ contacts: [] });
  assert.match(html, /Choose a nearby device and start messaging/);
  assert.match(html, /encrypted connections automatically/);
  assert.match(html, /does not independently verify/);
  assert.doesNotMatch(html, /Accept connection|Confirm match|Request pairing|type="checkbox"/);
});

test('blocking and explicit key reset remain available without a connection workflow', () => {
  const contacts = [false, true].map((revoked, index) => ({ deviceId: 'device-' + index, revoked, name: 'Peer ' + index, fingerprint: '', conversation: '192.0.2.' + (index + 2) + ':8889', address: '', publicKey: '' }));
  const html = render({ contacts }, 'device-0');
  assert.match(html, />Block device<\/button>/);
  assert.match(html, />Unblock device<\/button>/);
  assert.match(html, />Reset saved key<\/button>/);
  assert.match(html, /old key remains blocked/);
  assert.doesNotMatch(html, />Connect<\/button>|Accept connection/);
});

test('group parsing retains signed membership and group-invitation consent', () => {
  const legacy = { id: 'a'.repeat(32), name: 'History', ownerId: '192.0.2.1:8889', selfId: '192.0.2.2:8889', createdAt: 1, members: [{ id: '192.0.2.1:8889', displayName: 'Owner' }, { id: '192.0.2.2:8889', displayName: 'Me' }] };
  assert.equal(readGroup(legacy)?.securityVersion, 0);
  const secured = readGroup({ ...legacy, securityVersion: 1, pendingApproval: true, members: legacy.members.map(member => ({ ...member, deviceId: 'device-v1-' + member.id })) });
  assert.equal(secured?.securityVersion, 1); assert.equal(secured?.pendingApproval, true); assert.ok(secured?.members[0].deviceId);
});
