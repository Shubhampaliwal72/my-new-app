import assert from 'node:assert/strict';
import test from 'node:test';
import {validateQueuedFiles} from '../src/features/messaging/fileQueue';
import {parseScheduleTime} from '../src/features/messaging/ScheduledMessages';
import {mergeMessage,mergeHistory} from '../src/features/messaging/messages';
import {readMessage} from '../src/types/guards';
import {readGroupMessage} from '../src/features/groups/types';
import type {Message} from '../src/types/messenger';

test('file review validates bounds and names without reading or uploading file bytes',()=>{
 assert.equal(validateQueuedFiles([{name:'empty.txt',size:0},{name:'photo.png',size:25*1024*1024}],0),null);
 assert.match(validateQueuedFiles([{name:'huge.bin',size:25*1024*1024+1}],0)!,/25 MiB/);
 assert.match(validateQueuedFiles([{name:'safe',size:1}],10)!,/10 files/);
 assert.match(validateQueuedFiles([{name:'../secret',size:1}],0)!,/valid names/);
 assert.match(validateQueuedFiles([],0)!,/folders/);
});
test('schedule date parsing rejects invalid/past times and keeps local wall time',()=>{
 assert.throws(()=>parseScheduleTime('not-a-time'));
 assert.throws(()=>parseScheduleTime('2000-01-01T00:00'));
 const date=new Date(Date.now()+3600000);const value=date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')+'T'+String(date.getHours()).padStart(2,'0')+':'+String(date.getMinutes()).padStart(2,'0');
 assert.equal(parseScheduleTime(value),new Date(value).getTime());
});
test('reply metadata survives validated direct/group history and missing references are optional',()=>{
 const message={id:'reply',from:'A',to:'B',body:'answer',timestamp:1,outgoing:false,replyToMessageId:'original'};
 assert.equal(readMessage(message)?.replyToMessageId,'original');
 assert.equal(readMessage({...message,replyToMessageId:'x'.repeat(201)})?.replyToMessageId,undefined);
 assert.equal(readGroupMessage({...message,groupId:'group',senderId:'A',senderName:'A',status:'DELIVERED'})?.replyToMessageId,'original');
});
test('local deletion wins over late socket and history responses without changing other messages',()=>{
 const original:Message={id:'one',from:'me',to:'peer',body:'hidden',timestamp:1,outgoing:true,status:'SENDING'};
 const deleted={...original,body:'',deletedAt:2};
 const merged=mergeHistory([deleted],[{...original,status:'DELIVERED'}]);assert.equal(merged[0].deletedAt,2);assert.equal(merged[0].body,'');
 const second={...original,id:'two',body:'keep'};assert.equal(mergeMessage([...merged,second],{...original,status:'READ'})[1].body,'keep');
});
