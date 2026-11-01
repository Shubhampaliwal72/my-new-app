import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DevicePrivacyContent } from '../src/features/security/SecurityCenter';
import type { SecurityStatus } from '../src/features/security/api';
import { readGroup } from '../src/features/groups/types';
import {connectionIssue,responseErrorCode} from '../src/features/security/connectionIssue';
import MessageBubble from '../src/features/messaging/MessageBubble';
import {mergeMessage} from '../src/features/messaging/messages';
import type {Message} from '../src/types/messenger';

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

test('saved-key failures expose recovery for current codes and existing installed history',()=>{
 assert.equal(connectionIssue({errorCode:'DEVICE_KEY_CHANGED'}),'changed');
 assert.equal(connectionIssue({errorMessage:'encrypted connection failed: This device is blocked or its saved key changed. Review Privacy settings.'}),'changed');
 assert.equal(connectionIssue({errorCode:'DEVICE_BLOCKED',errorMessage:'saved key changed'}),'blocked');
 assert.equal(connectionIssue({errorMessage:'This message belongs to the previous device key. Reconnect the device before retrying.'}),'changed');
 assert.equal(connectionIssue({errorMessage:'This device is blocked.'}),'blocked');
 assert.equal(connectionIssue({errorMessage:'Connection timed out'}),null);
 assert.equal(responseErrorCode({payload:{errorCode:'DEVICE_KEY_CHANGED'}}),'DEVICE_KEY_CHANGED');
 const message:Message={id:'failed-key',from:'me',to:'192.0.2.2:8889',body:'Keep my message',timestamp:1,outgoing:true,status:'FAILED',errorCode:'DEVICE_KEY_CHANGED'};
 const props={msg:message,selectedPeerId:message.to,handleCancelMessage:()=>{},handleRetryMessage:()=>{},handleDeleteMessage:()=>{}};
 const markup=renderToStaticMarkup(React.createElement(MessageBubble,props));
 assert.match(markup,/saved connection changed/);assert.match(markup,/>Reconnect device<\/button>/);
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(MessageBubble,{...props,msg:{...message,status:'DELIVERED'}})),/>Reconnect device<\/button>/);
 assert.equal(mergeMessage([message],{...message,status:'SENDING',errorCode:undefined,errorMessage:undefined})[0].errorCode,undefined);
});

test('targeted reconnect reuses the privacy dialog and explains explicit retry without resetting other contacts',()=>{
 const contacts=[2,3].map(n=>({deviceId:'device-'+n,name:'Peer '+n,fingerprint:'',conversation:'192.0.2.'+n+':8889',address:'',revoked:false}));
 const markup=renderToStaticMarkup(React.createElement(DevicePrivacyContent,{status:{contacts},busy:false,confirm:'device-2',setConfirm:()=>{},action:()=>{},target:contacts[0].conversation}));
 assert.match(markup,/Peer 2/);assert.doesNotMatch(markup,/Peer 3/);
 assert.match(markup,/old key remains blocked/);assert.match(markup,/will not be resent until you choose Retry/);assert.match(markup,/>Reconnect device<\/button>/);
 const blocked=renderToStaticMarkup(React.createElement(DevicePrivacyContent,{status:{contacts:[{...contacts[0],revoked:true}]},busy:false,confirm:'',setConfirm:()=>{},action:()=>{},target:contacts[0].conversation}));
 assert.match(blocked,/This device is blocked/);assert.match(blocked,/>Unblock device<\/button>/);
});
