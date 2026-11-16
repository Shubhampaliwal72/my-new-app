import assert from 'node:assert/strict';
import test from 'node:test';
import {clearStatusText,readClearView,type ClearView} from '../src/features/messaging/clearApi';
import {authoritativeClearHistory,registerClearBoundary,survivesClear} from '../src/features/messaging/clearHistory';
import {readSocketEvent} from '../src/services/socketEvents';
import type {Message} from '../src/types/messenger';

const epoch='a'.repeat(32);
const row=(id:string,n:number):Message=>({id,body:id,from:'peer',to:'me',timestamp:n,outgoing:false,status:'DELIVERED',historyInstance:epoch+'-'+n});
const view:ClearView={requestId:'a'.repeat(32),revision:'1',scope:'everyone',state:'pending',localCount:2,peerCount:2,localCleared:true,peerConfirmed:false,expiresAt:100};

test('pending and uncertain clears never claim simultaneous or confirmed peer deletion',()=>{
 assert.match(clearStatusText(view),/^Pending:/);
 assert.doesNotMatch(clearStatusText(view),/^Confirmed:/);
 const uncertain={...view,state:'not-confirmed' as const};
 assert.match(clearStatusText(uncertain),/may or may not/);
 assert.match(clearStatusText({...view,state:'confirmed',peerConfirmed:true}),/acknowledged/);
 assert.match(clearStatusText({...view,scope:'me',state:'confirmed'}),/only on this device/);
 assert.throws(()=>readClearView({...view,peerConfirmed:true}));
 assert.throws(()=>readClearView({...view,scope:'me',state:'confirmed',peerConfirmed:true}));
});

test('clear operation parsing preserves full uint64 precision and rejects invalid counters',()=>{
 assert.equal(readClearView({...view,revision:'18446744073709551615'}).revision,'18446744073709551615');
 for(const revision of ['01','-1','1.0','18446744073709551616'])assert.throws(()=>readClearView({...view,revision}));
 assert.throws(()=>readClearView({...view,localCount:-1}));
});

test('scoped clear keeps newer messages and reused public IDs with fresh instances',()=>{
 const peer='scope-one';registerClearBoundary(peer,{epoch,through:'2'});
 assert.equal(survivesClear(peer,row('old',1)),false);
 assert.equal(survivesClear(peer,row('newer',3)),true);
 assert.equal(survivesClear(peer,row('old',4)),true);
});

test('delayed history response cannot resurrect a completed clear',()=>{
 const peer='scope-two';registerClearBoundary(peer,{epoch,through:'2'});
 const stale=authoritativeClearHistory(peer,[row('C',3)],[row('A',1)],[row('A',1)],{epoch,through:'0'});
 assert.equal(stale,null);
});

test('authoritative scoped sync preserves arrivals after the request and drops old cache rows',()=>{
 const peer='scope-three',a=row('A',1),c=row('C',3),d=row('D',4);
 const result=authoritativeClearHistory(peer,[a,c,d],[a,c],[c],{epoch,through:'2'});
 assert.deepEqual(result?.map(m=>m.id),['C','D']);
 const optimistic:Message={...row('optimistic',5),historyInstance:undefined,outgoing:true,status:'SENDING'};
 assert.equal(authoritativeClearHistory('scope-four',[optimistic],[optimistic],[],{epoch,through:'2'})?.length,1);
});

test('malformed scoped events cannot become blind full clears',()=>{
 assert.equal(readSocketEvent('messages_cleared',{peerId:'peer',scoped:true}),null);
 const event=readSocketEvent('messages_cleared',{peerId:'peer',scoped:true,epoch,through:'2'});
 assert.deepEqual(event,{peerId:'peer',scoped:true,epoch,through:'2'});
});
