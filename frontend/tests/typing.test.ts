import assert from 'node:assert/strict';
import test from 'node:test';
import {LocalTyping,RemoteTyping} from '../src/features/messaging/typing';
import type {TypingClock} from '../src/features/messaging/typing';

class Clock implements TypingClock {
 value=0;id=0;timers=new Map<number,{at:number;callback:()=>void}>();
 now(){return this.value}
 set(callback:()=>void,ms:number){const id=++this.id;this.timers.set(id,{at:this.value+ms,callback});return id}
 clear(id:unknown){this.timers.delete(id as number)}
 advance(ms:number){const end=this.value+ms;for(;;){const row=[...this.timers].filter(([,v])=>v.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!row)break;this.value=row[1].at;this.timers.delete(row[0]);row[1].callback()}this.value=end}
}
test('typing sends first, refreshes every 3 seconds, and stops after 3 seconds idle',()=>{
 const clock=new Clock(),events:{peer:string;typing:boolean;counter:number;at:number}[]=[];
 const local=new LocalTyping((peer,typing,counter)=>events.push({peer,typing,counter,at:clock.now()}),clock);
 local.input('peer','h');clock.advance(1500);local.input('peer','he');clock.advance(1500);
 assert.deepEqual(events.map(e=>[e.typing,e.at]),[[true,0],[true,3000]]);
 clock.advance(1499);assert.equal(events.length,2);clock.advance(1);
 assert.deepEqual(events.map(e=>[e.typing,e.at]),[[true,0],[true,3000],[false,4500]]);
 assert.deepEqual(events.map(e=>e.counter),[1,2,3]);
});
test('clear, send and conversation switch stop the previous peer immediately',()=>{
 const clock=new Clock(),events:unknown[]=[];const local=new LocalTyping((...args)=>events.push(args),clock);
 local.input('a','x');local.input('b','x');local.stop();local.input('a','x');local.input('a','');clock.advance(10000);
 assert.deepEqual(events,[['a',true,1],['a',false,2],['b',true,3],['b',false,4],['a',true,5],['a',false,6]]);
});
test('remote counter rejects stale start and stop; safety expires at five seconds',()=>{
 const clock=new Clock();let visible=new Map<string,number>();const remote=new RemoteTyping(value=>visible=value,clock);
 remote.receive('a',['a','name','ip'],true,3);clock.advance(3000);assert.equal(visible.has('a'),true);
 remote.receive('a',['a','name','ip'],false,2);assert.equal(visible.has('a'),true);
 clock.advance(2000);assert.equal(visible.size,0);
 remote.receive('a',['a'],false,5);remote.receive('a',['a'],true,4);assert.equal(visible.size,0);
});
test('message or offline peer clears all indicator aliases and timers',()=>{
 const clock=new Clock();let visible=new Map<string,number>();const remote=new RemoteTyping(value=>visible=value,clock);
 remote.receive('a',['a','name','ip'],true,1);remote.hide(['ip']);assert.equal(visible.size,0);assert.equal(clock.timers.size,0);
 remote.receive('a',['a','name','ip'],true,2);remote.hide(['a']);assert.equal(visible.size,0);remote.dispose();assert.equal(clock.timers.size,0);
});

test('typing counter does not restart when the same device changes address',()=>{
 const clock=new Clock(),events:{peer:string;typing:boolean;counter:number}[]=[];
 const local=new LocalTyping((peer,typing,counter)=>events.push({peer,typing,counter}),clock);
 local.input('old-address','h');local.input('live-address','he');
 assert.equal(events.at(-1)?.peer,'live-address');assert.equal(events.at(-1)?.typing,true);
 assert.ok(events[2].counter>events[1].counter,'new-address typing would be rejected as older than the preceding stopped event');
});
