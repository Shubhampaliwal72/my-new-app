import assert from 'node:assert/strict';
import test from 'node:test';
import { SimpleStompClient } from '../src/services/stomp';
import {TOPICS} from '../src/services/socketEvents';

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState=0; sent: string[]=[];
  onopen?:()=>void;onclose?:()=>void;onerror?:()=>void;onmessage?:(event:{data:string})=>void;
  constructor(readonly url: string){FakeWebSocket.instances.push(this);}
  send(frame:string){this.sent.push(frame);}
  close(){this.readyState=3;this.onclose?.();}
  open(){this.readyState=1;this.onopen?.();this.receive('CONNECTED\nversion:1.2\n\n\0');}
  receive(frame:string){this.onmessage?.({data:frame});}
}

test('actual STOMP client subscribes once, validates events, and cleans up across remount/reconnect', async t => {
  const original=Object.getOwnPropertyDescriptor(globalThis,'WebSocket');
  Object.defineProperty(globalThis,'WebSocket',{value:FakeWebSocket,writable:true,configurable:true});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'WebSocket',original);else Reflect.deleteProperty(globalThis,'WebSocket');});
  const client=new SimpleStompClient('ws://localhost/test');
  const typings: boolean[]=[];
  const unsubscribe=client.on('typing',event=>typings.push(event.isTyping));
  client.connect();client.connect();
  const first=FakeWebSocket.instances.at(-1)!;
  first.open();first.receive('CONNECTED\n\n\0');
  assert.equal(first.sent.filter(frame=>frame.includes('destination:/topic/typing')).length,1);
  assert.equal(first.sent.filter(frame=>frame.startsWith('SUBSCRIBE')).length,Object.keys(TOPICS).length);
  assert.equal(first.sent.filter(frame=>frame.includes('destination:/topic/messages/edited')).length,1);
  const frame=(body:unknown)=>`MESSAGE\ndestination:/topic/typing\n\n${JSON.stringify(body)}\0`;
  first.receive('\n'+frame({peerId:'peer',isTyping:true})+frame({peerId:'peer',isTyping:false}));
  assert.deepEqual(typings,[true,false]);
  first.receive(frame({peerId:'peer',isTyping:'yes'}));
  first.receive('MESSAGE\ndestination:/topic/typing\n\ninvalid\0');
  assert.deepEqual(typings,[true,false]);
  unsubscribe();first.receive(frame({peerId:'peer',isTyping:true}));
  assert.equal(typings.length,2);
  client.disconnect();client.connect();
  const second=FakeWebSocket.instances.at(-1)!;
  assert.notEqual(second,first);
  second.open();
  first.onclose?.();
  assert.equal(client.getConnected(),true,'stale close callbacks cannot close a newer socket');
  second.close();
  await new Promise(resolve=>setTimeout(resolve,400));
  const third=FakeWebSocket.instances.at(-1)!;
  assert.notEqual(third,second);
  third.open();assert.equal(client.getConnected(),true);
  client.disconnect();
  assert.equal(client.getConnected(),false);
});

test('message and peer events cross the typed validation boundary', t=>{
  const original=Object.getOwnPropertyDescriptor(globalThis,'WebSocket');
  Object.defineProperty(globalThis,'WebSocket',{value:FakeWebSocket,writable:true,configurable:true});
  t.after(()=>{if(original)Object.defineProperty(globalThis,'WebSocket',original);else Reflect.deleteProperty(globalThis,'WebSocket');});
  const client=new SimpleStompClient();let count=0;
  client.on('message',()=>count++);
  client.connect();const socket=FakeWebSocket.instances.at(-1)!;socket.open();
  socket.receive('MESSAGE\ndestination:/topic/messages\n\n{"body":"missing identity"}\0');
  socket.receive('MESSAGE\ndestination:/topic/messages\n\n{"id":"id","from":"peer","to":"me","body":"hi","timestamp":1,"outgoing":false}\0');
  assert.equal(count,1);client.disconnect();
});
