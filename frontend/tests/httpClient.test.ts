import assert from 'node:assert/strict';
import test from 'node:test';
import {BackendHttpClient,ApiError} from '../src/services/httpClient';
import {electronBridge} from '../src/integrations/electron/bridge';

test('browser requests honor configured addresses and preserve SENDING',async t=>{
  t.mock.method(globalThis,'fetch',async(input:Parameters<typeof fetch>[0],options?:RequestInit)=>{
    assert.equal(input,'http://localhost:8123/api/messages');
    assert.equal(new Headers(options?.headers).get('content-type'),'application/json');
    return Response.json({status:'SENDING'});
  });
  const response=await new BackendHttpClient('http://localhost:8123').request<{status:string}>('/api/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
  assert.equal(response.status,'SENDING');
});

test('HTTP failure retains typed backend details',async t=>{
  t.mock.method(globalThis,'fetch',async()=>Response.json({errorMessage:'Peer unreachable'},{status:504}));
  await assert.rejects(new BackendHttpClient('').request('/api/messages'),(error:unknown)=>error instanceof ApiError && error.status===504 && error.message==='Peer unreachable');
});

test('deadline covers response body reading and caller aborts remain cancellation',async t=>{
  t.mock.method(globalThis,'fetch',async(_input:Parameters<typeof fetch>[0],options?:RequestInit)=>({text:()=>new Promise((_resolve,reject)=>options?.signal?.addEventListener('abort',()=>reject(options.signal?.reason),{once:true}))}) as Response);
  await assert.rejects(new BackendHttpClient('').request('/api/messages',{},15),(error:unknown)=>error instanceof ApiError && error.isTimeout);
  const controller=new AbortController();controller.abort();
  await assert.rejects(new BackendHttpClient('').request('/api/messages',{signal:controller.signal}),(error:unknown)=>error instanceof ApiError && !error.isTimeout && /cancelled/.test(error.message));
});

test('IPC deadline and cancellation never fall back to a second HTTP attempt',async t=>{
  const original=electronBridge.invokeBackend;
  t.after(()=>{electronBridge.invokeBackend=original;});
  electronBridge.invokeBackend=()=>new Promise(()=>{});
  const fetch=t.mock.method(globalThis,'fetch',async()=>{throw new Error('Unexpected fallback');});
  await assert.rejects(new BackendHttpClient('').request('/api/messages',{},15),(error:unknown)=>error instanceof ApiError && error.isTimeout);
  assert.equal(fetch.mock.callCount(),0);
});

test('an unavailable IPC bridge falls back with the original stable message ID',async t=>{
  const original=electronBridge.invokeBackend;t.after(()=>{electronBridge.invokeBackend=original;});
  electronBridge.invokeBackend=async()=>{throw new Error('Bridge unavailable');};
  t.mock.method(globalThis,'fetch',async(_input:Parameters<typeof fetch>[0],options?:RequestInit)=>{
    assert.equal(JSON.parse(String(options?.body)).id,'stable-id');return Response.json({status:'DELIVERED'});
  });
  assert.deepEqual(await new BackendHttpClient('').request('/api/messages',{method:'POST',body:'{"id":"stable-id"}'}),{status:'DELIVERED'});
});
