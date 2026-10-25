import assert from 'node:assert/strict';
import test from 'node:test';
import {readMessage} from '../src/types/guards';
import {MAX_FILE_SIZE,uploadFile} from '../src/services/fileTransfer';
const attachment={id:'a'.repeat(32),name:'report.txt',size:5,type:'text/plain',sha256:'b'.repeat(64)};
const message={id:'file-message',type:'FILE',body:'report.txt',from:'me',to:'peer',outgoing:true,timestamp:1,status:'SENDING',fileAttachment:attachment};
test('binary file metadata survives validation without putting file bytes into the body',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(_url,options)=>{
  assert.ok(options?.body instanceof FormData);
  const file=options.body.get('file');assert.ok(file instanceof File);assert.equal(await file.text(),'Hello');
  return new Response(JSON.stringify(message),{status:200,headers:{'Content-Type':'application/json'}});
 };
 try{const response=await uploadFile(new File(['Hello'],'report.txt',{type:'text/plain'}),'peer','file-message');assert.deepEqual(response.fileAttachment,attachment);assert.equal(response.body,'report.txt');assert.equal(response.status,'SENDING');}
 finally{globalThis.fetch=original;}
});
test('file limits and malformed metadata are rejected',async()=>{
 await assert.rejects(uploadFile(new File([new Uint8Array(MAX_FILE_SIZE+1)],'too-big.bin'),'peer','id'),/25 MB/);
 assert.equal(readMessage({...message,fileAttachment:{...attachment,id:'../outside'}})?.fileAttachment,undefined);
 assert.equal(readMessage({...message,fileAttachment:{...attachment,size:.5}})?.fileAttachment,undefined);
});
