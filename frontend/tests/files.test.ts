import assert from 'node:assert/strict';
import test from 'node:test';
import {readMessage} from '../src/types/guards';
import {uploadFile,fileSize} from '../src/services/fileTransfer';
const attachment={id:'a'.repeat(32),name:'report.txt',size:5,type:'text/plain',sha256:'b'.repeat(64)};
const message={id:'file-message',type:'FILE',body:'report.txt',from:'me',to:'peer',outgoing:true,timestamp:1,status:'SENDING',fileAttachment:attachment};

test('file upload streams a File, reports upload progress and preserves queued status',async()=>{
 const original=globalThis.XMLHttpRequest;const file=new File(['Hello'],'report.txt',{type:'text/plain'});const progress:unknown[]=[];
 class Upload {
  upload:{onprogress?:(event:unknown)=>void;onload?:()=>void}={};onload?:()=>void;onabort?:()=>void;status=200;responseText=JSON.stringify(message);
  open(method:string,url:string){assert.equal(method,'POST');assert.match(url,/name=report.txt/)}
  setRequestHeader(name:string,value:string){assert.equal(name,'Content-Type');assert.equal(value,'text/plain')}
  send(body:unknown){assert.equal(body,file);this.upload.onprogress?.({lengthComputable:true,loaded:5,total:5});this.upload.onload?.();this.onload?.()}
  abort(){this.onabort?.()}
 }
 Object.assign(globalThis,{XMLHttpRequest:Upload});
 try{const result=await uploadFile(file,'peer','file-message',undefined,value=>progress.push(value));assert.deepEqual(result.fileAttachment,attachment);assert.equal(result.status,'SENDING');assert.ok(progress.some(value=>JSON.stringify(value).includes('100')))}finally{globalThis.XMLHttpRequest=original}
});

test('folder upload preserves relative paths in multipart parts without reading file bytes',async()=>{
 const original=globalThis.XMLHttpRequest;
 class Upload {
  upload={};onload?:()=>void;onabort?:()=>void;status=200;responseText=JSON.stringify(message);
  open(_method:string,url:string){assert.match(url,/files\/folder\?/)}
  send(body:FormData){assert.equal(body.get('path'),'Project/nested/report.txt');assert.ok(body.get('file') instanceof File);this.onload?.()}
  abort(){this.onabort?.()}
 }
 Object.assign(globalThis,{XMLHttpRequest:Upload});
 try{await uploadFile({name:'Project',entries:[{file:new File(['Hello'],'report.txt'),path:'Project/nested/report.txt'}]},'peer','folder')}finally{globalThis.XMLHttpRequest=original}
});

test('large file metadata has no old size cap and malformed metadata is rejected',()=>{
 assert.equal(readMessage({...message,fileAttachment:{...attachment,size:8*1024*1024*1024}})?.fileAttachment?.size,8*1024*1024*1024);
 assert.equal(readMessage({...message,fileAttachment:{...attachment,id:'../outside'}})?.fileAttachment,undefined);
 assert.equal(readMessage({...message,fileAttachment:{...attachment,size:.5}})?.fileAttachment,undefined);
 assert.equal(fileSize(8*1024*1024*1024),'8.0 GB');
});
