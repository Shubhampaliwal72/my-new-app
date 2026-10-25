import assert from 'node:assert/strict';
import test from 'node:test';
import {peerForKey,reconcilePeers} from '../src/features/contacts/peerIdentity';
import {typingIdentity} from '../src/features/messaging/typingIdentity';
import {reconcilePeerConversations} from '../src/features/messaging/messages';
import type {Peer,Message} from '../src/types/messenger';

const live:Peer={id:'192.0.2.7:8889',ipAddress:'192.0.2.7',tcpPort:8889,hostname:'DESKTOP-REMOTE',displayName:'Desktop',status:'ONLINE',lastSeenEpochMs:20};
const stale:Peer={...live,id:'172.20.10.4:8889',ipAddress:'172.20.10.4',status:'OFFLINE',lastSeenEpochMs:1};

test('one live device replaces its offline address in complete peer snapshots',()=>{
 const peers=reconcilePeers([], [stale,live]);assert.equal(peers.length,1);assert.equal(peers[0].id,live.id);assert.deepEqual(peers[0].aliases,[stale.id]);assert.equal(peerForKey(peers,stale.id)?.id,live.id);
 assert.deepEqual(reconcilePeers(peers,[]),[],'removed peers must not remain forever');
});
test('TCP refresh with omitted hostname retains known identity without merging display names',()=>{
 const peers=reconcilePeers([live],[{...live,hostname:undefined},stale]);assert.equal(peers.length,1);assert.equal(peers[0].hostname,live.hostname);
 const other={...stale,hostname:'DIFFERENT-PC',status:'ONLINE' as const};assert.equal(reconcilePeers([], [live,other]).length,2);
 assert.equal(reconcilePeers([], [live,{...stale,status:'ONLINE'}]).length,2,'two live endpoints with ambiguous hostnames must remain distinct');
 assert.equal(reconcilePeers([], [live,{...stale,tcpPort:8890,id:'172.20.10.4:8890'}]).length,2);
});
test('an older HTTP snapshot cannot undo newer socket liveness',()=>{
 assert.equal(reconcilePeers([live],[{...live,status:'OFFLINE',lastSeenEpochMs:1}])[0].status,'ONLINE');
 assert.equal(reconcilePeers([live],[{...live,status:'OFFLINE'}])[0].status,'OFFLINE');
});
test('typing belongs to the live canonical endpoint even when an offline alias shares its name',()=>{
 const peers=reconcilePeers([],[stale,live]);
 assert.deepEqual(typingIdentity(peers,{ipAddress:'192.0.2.1',tcpPort:8889},{peerId:stale.id,from:live.displayName,senderIp:live.ipAddress,isTyping:true}),[live.id]);
 assert.deepEqual(typingIdentity(peers,{ipAddress:'192.0.2.1',tcpPort:8889},{peerId:live.id,from:'My own display name',isTyping:true}),[live.id]);
 assert.deepEqual(typingIdentity(peers,{ipAddress:live.ipAddress,tcpPort:live.tcpPort},{peerId:live.id,isTyping:true}),[]);
});
test('address consolidation preserves and deduplicates history without duplicated unread counts',()=>{
 const old:Message={id:'old',from:'peer',to:'me',body:'earlier',timestamp:1,outgoing:false,status:'DELIVERED'};
 const recent:Message={...old,id:'recent',timestamp:2};const peers=reconcilePeers([],[stale,live]);
 const result=reconcilePeerConversations({[stale.id]:[old],[live.id]:[old,recent]},peers);
 assert.deepEqual(Object.keys(result),[live.id]);assert.deepEqual(result[live.id].map(message=>message.id),['old','recent']);assert.equal(result[live.id][0].status,'DELIVERED');
 assert.equal(reconcilePeerConversations(result,peers),result);
});
