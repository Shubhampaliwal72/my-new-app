import assert from 'node:assert/strict';
import test from 'node:test';
import { clearConversation, markConversationRead, mergeHistory, mergeMessage, messageConversation, readPersistedMessages, sameConversation, unreadCounts } from '../src/features/messaging/messages';
import { submitMessage } from '../src/features/messaging/submitMessage';
import { readMessage, readNetworkState, readPeer } from '../src/types/guards';
import type { Message, Peer } from '../src/types/messenger';

const message = (overrides: Partial<Message> = {}): Message => ({id:'stable-id',from:'peer',to:'me',body:'hello',timestamp:100,outgoing:false,status:'DELIVERED',...overrides});

test('HTTP, socket and history updates merge by stable ID without downgrading READ', () => {
  let list = mergeMessage([], message({outgoing:true,status:'READ'}));
  for (const status of ['SENDING','SENT','FAILED','DELIVERED'] as const) list = mergeMessage(list,message({outgoing:true,status}));
  assert.equal(list.length,1);
  assert.equal(list[0].status,'READ');
  assert.equal(list[0].errorMessage,undefined);
  list = mergeHistory(list,[message({outgoing:true,status:'SENDING'})]);
  assert.equal(list[0].status,'READ');
});

test('different stable IDs preserve repeated equal text; history merges exact IDs', () => {
  const list = mergeHistory([message()], [message(),message({id:'second-id',timestamp:101})]);
  assert.deepEqual(list.map(item=>item.id),['stable-id','second-id']);
});

test('history preserves sender sequence and inbound local arrival time', () => {
  assert.deepEqual(mergeHistory([], [message({id:'later',seq:2,timestamp:1}),message({id:'first',seq:1,timestamp:10})]).map(item=>item.id),['first','later']);
  assert.equal(mergeHistory([], [message({from:'a',id:'later',localReceiveTimestamp:200}),message({from:'b',id:'first',localReceiveTimestamp:150})])[0].id,'first');
});

test('reading and clearing one conversation preserve unrelated unread counts', () => {
  const before = {'192.168.1.1:8889':[message()], '192.168.1.10:8889':[message({id:'other'})]};
  const read = markConversationRead(before,'192.168.1.1');
  assert.deepEqual(unreadCounts(read),{'192.168.1.1:8889':0,'192.168.1.10:8889':1});
  const cleared = clearConversation(read,'192.168.1.1');
  assert.deepEqual(Object.keys(cleared),['192.168.1.10:8889']);
  assert.equal(before['192.168.1.1:8889'][0].status,'DELIVERED');
  assert.equal(sameConversation('192.168.1.1:8889','192.168.1.1:8890'),false);
});

test('peer identity resolves inbound and outbound aliases to canonical conversations', () => {
  const peer: Peer = {id:'peer-id',displayName:'Station',ipAddress:'192.168.1.2',tcpPort:8889,status:'ONLINE',lastSeenEpochMs:0};
  assert.equal(messageConversation(message({senderPeerId:'192.168.1.2:8889'}),[peer]),'peer-id');
  assert.equal(messageConversation(message({outgoing:true,targetPeerId:'peer-id'}),[peer]),'peer-id');
});

test('untrusted messages, peers, profiles and stored history are validated', () => {
  assert.equal(readMessage({id:'bad',body:5}),null);
  assert.equal(readMessage(message({timestamp:NaN})),null);
  assert.equal(readPeer({id:'bad',tcpPort:99999}),null);
  assert.deepEqual(readPersistedMessages({broken:2,valid:[message(),null,{id:'bad'}]}).valid.map(item=>item.id),['stable-id']);
  assert.equal(readMessage(message({status:'PENDING' as never}))?.status,'SENDING');
  assert.equal(readNetworkState({hostname:4,adapters:[{}, {name:'LAN',ip:'192.168.1.2'}]})?.hostname,undefined);
});

test('real submit workflow resets and focuses composer before a hanging network dispatch', () => {
  const order: string[] = [];
  let bubble: Message | undefined;
  const start = performance.now();
  const result = submitMessage({text:' hello ',target:'peer',resetComposer:()=>order.push('reset/focus/stop typing'),
    addMessage:message=>{bubble=message;order.push('bubble');},dispatch:message=>{
      assert.equal(message.id,bubble?.id);order.push('network');return new Promise(()=>{});
    }});
  assert.equal(result,undefined);
  assert.deepEqual(order,['reset/focus/stop typing','bubble','network']);
  assert.equal(bubble?.status,'SENDING');
  assert.equal(bubble?.body,'hello');
  assert.ok(performance.now()-start<1000,'submission does not await a network result');
});

test('self-station submit stays local; invalid or oversized input does nothing', () => {
  let appended=0, dispatched=0;
  const options={resetComposer:()=>{},addMessage:()=>appended++,dispatch:()=>dispatched++};
  submitMessage({...options,text:'local',target:'self-station'});
  for(const text of ['', ' ', 'x'.repeat(20001)]) submitMessage({...options,text,target:'peer'});
  assert.equal(appended,1);assert.equal(dispatched,0);
});
