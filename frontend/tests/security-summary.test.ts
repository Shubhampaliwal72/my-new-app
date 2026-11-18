import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deviceSecuritySummary, type SecurityModel} from '../src/features/security/securitySummary';
import {SecurityIndicator} from '../src/features/security/ConversationSecurity';
import {DevicePrivacyContent} from '../src/features/security/SecurityCenter';
import PairingRequests from '../src/features/security/PairingRequests';
import GroupSecurityDetails from '../src/features/security/GroupSecurityDetails';
import type {SecurityContact,PairingSession} from '../src/features/security/api';
import type {Group} from '../src/features/groups/types';

const target='192.0.2.2:8889',now=2000;
const contact:SecurityContact={deviceId:'original-key',fingerprint:'f'.repeat(64),name:'Peer',conversation:target,address:target,revoked:false,verification:'paired',approvedAt:1};
const request:PairingSession={id:'request',address:target,deviceId:contact.deviceId,state:'compare',expiresAt:3000,outgoing:false};
const model=(contacts:SecurityContact[]=[],sessions:PairingSession[]=[]):SecurityModel=>({status:{contacts,sessions},error:''});

test('security summary never infers pairing from presence, names or unavailable status',()=>{
  assert.equal(deviceSecuritySummary(null,target,now).state,'checking');
  assert.equal(deviceSecuritySummary({status:null,error:'offline'},target,now).state,'unavailable');
  assert.equal(deviceSecuritySummary({status:{contacts:[contact]},error:'stale'},target,now).state,'unavailable');
  assert.equal(deviceSecuritySummary(model(),target,now).state,'unknown');
  assert.equal(deviceSecuritySummary(model([{...contact,conversation:'another',address:target}]),target,now).state,'unknown');
  assert.equal(deviceSecuritySummary(model([contact]),'unrelated-device',now).state,'unknown');
  assert.equal(deviceSecuritySummary(null,'self-station',now).state,'self');
});

test('pairing summaries distinguish saved approval, legacy, pending, failure and expiry',()=>{
  const paired=deviceSecuritySummary(model([contact]),target,now);
  assert.equal(paired.state,'paired');
  assert.match(paired.description,/does not report a live connection/);
  assert.match(paired.description,/not encrypted on disk/);
  assert.equal(deviceSecuritySummary(model([{...contact,approvedAt:0}]),target,now).state,'legacy');
  assert.equal(deviceSecuritySummary(model([{...contact,verification:'legacy-unverified'}]),target,now).state,'legacy');
  for(const state of ['compare','waiting','confirming'])assert.equal(deviceSecuritySummary(model([],[{...request,state}]),target,now).state,'pending');
  assert.equal(deviceSecuritySummary(model([],[{...request,expiresAt:now}]),target,now).state,'expired');
  assert.equal(deviceSecuritySummary(model([{...contact,verification:'pending'}],[{...request,expiresAt:now}]),target,now).state,'expired');
  assert.equal(deviceSecuritySummary(model([],[{...request,state:'failed'}]),target,now).state,'failed');
  assert.equal(deviceSecuritySummary(model([],[{...request,address:'another'}]),target,now).state,'unknown');
});

test('blocked and reset keys cannot show as paired and replacement approval has exact scope',()=>{
  assert.equal(deviceSecuritySummary(model([{...contact,revoked:true}]),target,now).state,'blocked');
  const reset={...contact,conversation:'',revoked:true,verification:'reset' as const,approvedAt:0};
  assert.equal(deviceSecuritySummary(model([reset]),target,now).state,'reset');
  const replacement={...contact,deviceId:'new-key'};
  assert.equal(deviceSecuritySummary(model([reset,replacement]),target,now).state,'paired');
  assert.equal(deviceSecuritySummary(model([reset,replacement]),target,now,contact.deviceId).state,'reset');
  assert.equal(deviceSecuritySummary(model([replacement]),target,now,contact.deviceId).state,'changed');
  assert.equal(deviceSecuritySummary(model([contact]),target,now,contact.deviceId).state,'paired');
  assert.notEqual(deviceSecuritySummary(model([{...contact,conversation:'another'}]),target,now,contact.deviceId).state,'paired');
});

test('header indicator provides keyboard action and honest labels without an encryption assertion',()=>{
  for(const current of [null,model(),model([contact]),model([{...contact,revoked:true}])]){
    const summary=deviceSecuritySummary(current,target,now);
    const html=renderToStaticMarkup(React.createElement(SecurityIndicator,{summary,onClick:()=>{}}));
    assert.match(html,/<button type="button"/);
    assert.ok(html.includes('Device security: '+summary.label));
    assert.ok(html.includes('data-security-state="'+summary.state+'"'));
    assert.doesNotMatch(html,/end-to-end|MLS enabled|all secure/);
  }
});

test('targeted privacy opens a signed member key and excludes unrelated comparison requests',()=>{
  const session={...request,expiresAt:Date.now()+60000,comparison:'c'.repeat(64)};
  const status={contacts:[contact],sessions:[session,{...session,id:'other',address:'other',deviceId:'other-key',comparison:'d'.repeat(64)}]};
  const html=renderToStaticMarkup(React.createElement(DevicePrivacyContent,{status,target:contact.deviceId,busy:false,confirm:'',setConfirm:()=>{},action:()=>{}}));
  assert.match(html,/Paired · codes confirmed/);
  assert.match(html,/Codes confirmed on this PC/);
  assert.match(html,/cccccccc/);
  assert.doesNotMatch(html,/dddddddd/);
  const expired=renderToStaticMarkup(React.createElement(PairingRequests,{status:{...status,sessions:[{...session,expiresAt:1}]},target,busy:false,action:()=>{}}));
  assert.match(expired,/Recent pairing issue/);
  assert.doesNotMatch(expired,/Confirm matching code/);
});

test('group details separate signed membership, invitation consent and unknown pairing',()=>{
  const group:Group={id:'a'.repeat(32),name:'Team',ownerId:'self',selfId:'self',createdAt:1,unread:0,invitations:{},securityVersion:1,revision:3,state:'invited',members:[{id:'self',displayName:'Me'},{id:target,deviceId:contact.deviceId,displayName:'Peer'}]};
  const html=renderToStaticMarkup(React.createElement(GroupSecurityDetails,{group,review:()=>{}}));
  assert.match(html,/Creator-signed membership · revision 3/);
  assert.match(html,/invitation is not membership approval/);
  assert.match(html,/Checking pairing/);
  assert.match(html,/not MLS group encryption/);
  assert.match(html,/Review device security for Peer/);
  assert.doesNotMatch(html,/Paired key|all secure|end-to-end encrypted/);
});
