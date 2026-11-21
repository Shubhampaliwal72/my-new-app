import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {searchHistory} from '../src/services/historySearch';
import Presence from '../src/components/ui/Presence';
import IdentityCard from '../src/components/IdentityCard';
import ComposerInput from '../src/features/messaging/ComposerInput';

test('shared history search sends the explicit direct or group scope through one boundary',async()=>{
 const original=globalThis.fetch;
 try{
  for(const conversation of ['192.0.2.2:8889','a'.repeat(32),'']){
   globalThis.fetch=async(url,options)=>{const query=new URL(String(url),'http://localhost').searchParams;assert.equal(query.get('conversation'),conversation);assert.equal(query.get('q'),'hello');assert.equal(query.get('offset'),'50');assert.ok(options?.signal);return new Response(JSON.stringify({results:[],total:0}),{status:200})};
   assert.deepEqual(await searchHistory({text:'hello',sender:'',kind:'any',conversation,after:'',before:''},50,new AbortController().signal),{results:[],total:0});
  }
 }finally{globalThis.fetch=original}
});
test('online and offline states use the same round-dot component and keep their labels',()=>{
 for(const online of [false,true]){
  const markup=renderToStaticMarkup(React.createElement(Presence,{online}));assert.match(markup,/ui-status-dot/);assert.match(markup,new RegExp(online?'Online':'Offline'));
  const identity=renderToStaticMarkup(React.createElement(IdentityCard,{displayName:'Peer',status:online?'ONLINE':'OFFLINE',subtitle:'Last message'}));
  assert.equal((identity.match(/ui-status-dot/g)||[]).length,1);assert.match(identity,new RegExp(online?'is-online':'Offline'));
 }
});
test('contact identity card exposes a clearly private local label when one is assigned',()=>{
 const labeled=renderToStaticMarkup(React.createElement(IdentityCard,{displayName:'Studio PC',localLabel:'Design team'}));
 assert.match(labeled,/Design team/);assert.match(labeled,/Private label stored on this device/);
 const unlabeled=renderToStaticMarkup(React.createElement(IdentityCard,{displayName:'Studio PC'}));
 assert.doesNotMatch(unlabeled,/ui-contact-label/);
});
test('composer shows the newline hint inside its input shell while preserving keyboard descriptions',()=>{
 const markup=renderToStaticMarkup(React.createElement(ComposerInput,{isLight:false,value:'A draft',change:()=>{},submit:()=>{},inputRef:{current:null}}));
 assert.match(markup,/composer-input-shell/);assert.match(markup,/composer-inline-hint/);assert.match(markup,/Shift\+Enter for a new line/);assert.doesNotMatch(markup,/<p[^>]*composer-shortcuts/);
});
