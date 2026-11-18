import assert from 'node:assert/strict';
import test from 'node:test';
import {FILE_LIMITS,folderPathProblem} from '../src/features/messaging/filePolicy';
import {readDroppedSelections,validateSelection,validateQueuedFiles,type FolderUpload} from '../src/features/messaging/fileQueue';
import {uploadFile} from '../src/services/fileTransfer';

const file=new File(['data'],'note.txt');
const folder=(paths:string[]):FolderUpload=>({name:'Root',entries:paths.map(path=>({file,path}))});

test('folder review bounds actual files, paths, duplicates and queue metadata',()=>{
 assert.equal(folderPathProblem(Array(32).fill('d').join('/')),null);
 assert.match(folderPathProblem(Array(33).fill('d').join('/'))!,/32 path segments/);
 for(const path of ['../file','/file','Root//file','Root/../file','Root/./file','Root\\file','C:/file','Root/bad.','Root/bad ','Root/a?b'])assert.ok(folderPathProblem(path),path);
 assert.equal(validateSelection(folder(['图片/你好.txt'])),null);
 assert.match(validateSelection(folder(['Root/a','Root/A']))!,/duplicate/);
 assert.equal(validateSelection(folder(Array.from({length:10000},(_,n)=>'Root/'+n))),null);
 assert.match(validateSelection(folder(Array.from({length:10001},(_,n)=>'Root/'+n)))!,/10000 files/);
 assert.match(validateQueuedFiles([{name:'a',size:1}],10000)!,/10000 files/);
 assert.equal(validateQueuedFiles([{name:'large.bin',size:8*1024*1024*1024}]),null);
});

function directory(name:string,children:FileSystemEntry[]):FileSystemEntry {
 return {name,isDirectory:true,isFile:false,createReader:()=>{let done=false;return {readEntries:(resolve:(rows:FileSystemEntry[])=>void)=>{resolve(done?[]:children);done=true}}}} as unknown as FileSystemEntry;
}
function leaf(name:string,read:(resolve:(file:File)=>void)=>void=resolve=>resolve(file)):FileSystemEntry {
 return {name,isFile:true,isDirectory:false,file:read} as unknown as FileSystemEntry;
}
function item(entry:FileSystemEntry):DataTransferItem{return {kind:'file',webkitGetAsEntry:()=>entry} as DataTransferItem}

test('Explorer folder walking stops at depth and file bounds before retaining more entries',async()=>{
 let reads=0;
 const children=Array.from({length:FILE_LIMITS.folderFiles+1},(_,n)=>leaf('f'+n,resolve=>{reads++;resolve(file)}));
 await assert.rejects(readDroppedSelections([item(directory('Root',children))],[]),/10000 files/);
 assert.equal(reads,10000);
 reads=0;
 await assert.rejects(readDroppedSelections([item(directory('One',children.slice(0,6000))),item(directory('Two',children.slice(0,6000)))],[]),/10000 files/);
 assert.equal(reads,10000,'multiple folders share the same enumeration budget');
 let nested=leaf('last');for(let n=0;n<33;n++)nested=directory('d',[nested]);
 await assert.rejects(readDroppedSelections([item(nested)],[]),/32 path segments/);
});

test('cancelling folder reads prevents late callbacks from adding a partial selection',async()=>{
 const controller=new AbortController();let finish:((file:File)=>void)|undefined;
 const pending=readDroppedSelections([item(directory('Root',[leaf('later',resolve=>{finish=resolve})]))],[],controller.signal);
 await new Promise(resolve=>setTimeout(resolve,0));controller.abort();finish!(file);
 await assert.rejects(pending,error=>error instanceof DOMException&&error.name==='AbortError');
 assert.equal((await readDroppedSelections([item(directory('Root',[leaf('ready')]))],[])).length,1);
});

test('invalid programmatic upload is rejected before constructing an HTTP request',async()=>{
 const original=globalThis.XMLHttpRequest;let constructed=0;
 class Upload {constructor(){constructed++}}
 Object.assign(globalThis,{XMLHttpRequest:Upload});
 try{await assert.rejects(uploadFile(folder(['Root/../bad']),'peer','id'),/valid relative/);assert.equal(constructed,0)}finally{globalThis.XMLHttpRequest=original}
});
