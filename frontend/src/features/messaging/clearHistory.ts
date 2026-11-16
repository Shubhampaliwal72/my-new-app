import type {Message} from '../../types/messenger';
import {mergeHistory} from './messages';

export type ClearBoundary={epoch:string;through:string};
const boundaries=new Map<string,ClearBoundary>();
const canonicalCounter=(v:string)=>/^(0|[1-9][0-9]{0,19})$/.test(v)&&BigInt(v)<=18446744073709551615n;
export function validClearBoundary(value:ClearBoundary):boolean {
  return /^[a-f0-9]{32}$/.test(value.epoch)&&canonicalCounter(value.through);
}
export function registerClearBoundary(peer:string,value:ClearBoundary):boolean {
  if(!validClearBoundary(value))return false;
  const old=boundaries.get(peer);
  if(old&&old.epoch===value.epoch&&BigInt(old.through)>BigInt(value.through))return false;
  boundaries.set(peer,value);return true;
}
export function survivesClear(peer:string,message:Message):boolean {
  const bound=boundaries.get(peer),row=message.historyInstance;
  if(!bound||!row||!row.startsWith(bound.epoch+'-'))return true;
  const counter=row.slice(bound.epoch.length+1);
  return !canonicalCounter(counter)||BigInt(counter)>BigInt(bound.through);
}
export function authoritativeClearHistory(peer:string,current:Message[],started:Message[],history:Message[],boundary:ClearBoundary):Message[]|null {
  if(!registerClearBoundary(peer,boundary))return null;
  const before=new Set(started.map(m=>m.historyInstance||m.id));
  const concurrent=current.filter(m=>!before.has(m.historyInstance||m.id)||!m.historyInstance&&m.outgoing&&(m.status==='SENDING'||m.status==='FAILED'));
  return mergeHistory(concurrent,history).filter(m=>survivesClear(peer,m));
}
