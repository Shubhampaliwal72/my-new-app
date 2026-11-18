// Renderer-only negative XHR fixtures; real HTTP/TLS refusals are tested in Go.
module.exports=async({evaluate,waitFor,checks,messages,files,capture,output})=>{
 const fs=require('node:fs'),path=require('node:path'),before=files.size;
 const picker=async(relative)=>evaluate(relative=>{
  const input=document.querySelector('[aria-label="Choose folder"]'),transfer=new DataTransfer(),file=new File(['data'],'note.txt');
  Object.defineProperty(file,'webkitRelativePath',{value:relative});transfer.items.add(file);input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
 },relative);
 await picker(Array(33).fill('d').join('/')+'/note.txt');
 await waitFor(()=>evaluate(()=>document.querySelector('[aria-label="Application notifications"]')?.textContent.includes('32 path segments')),'folder depth is rejected by the existing review UI');
 if(await evaluate(()=>!!document.querySelector('.pending-files'))||files.size!==before)throw new Error('Invalid folder was queued/uploaded');
 const drop=async(name)=>evaluate(name=>{
  window.__s06Folders||={};
  const entry={name,isDirectory:true,isFile:false,createReader(){let read=false;return{readEntries(done){if(read){done([]);return}read=true;window.__s06Folders[name]=done}}}};
  const event=new Event('drop',{bubbles:true,cancelable:true});Object.defineProperty(event,'dataTransfer',{value:{types:['Files'],files:[],items:[{kind:'file',webkitGetAsEntry:()=>entry}]}});document.querySelector('.file-drop-zone').dispatchEvent(event);
 },name);
 const stop=()=>evaluate(()=>[...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Stop reading').click());
 await drop('Old');await waitFor(()=>evaluate(()=>!![...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Stop reading')),'folder enumeration exposes cancellation');await stop();
 await drop('New');
 await evaluate(()=>window.__s06Folders.Old([]));
 await waitFor(()=>evaluate(()=>!![...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Stop reading')),'late cancelled callback does not hide the new read');
 await evaluate(()=>window.__s06Folders.New([{name:'note.txt',isFile:true,isDirectory:false,file:done=>done(new File(['data'],'note.txt'))}]));
 await waitFor(()=>evaluate(()=>document.querySelector('.pending-files')?.textContent.includes('New')&&!document.querySelector('.pending-files')?.textContent.includes('Old')),'only current folder reaches review');
 await evaluate(()=>[...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Discard').click());
 await evaluate(()=>{
  const transfer=new DataTransfer();transfer.items.add(new File(['data'],'retry-storage.txt'));const input=document.querySelector('[aria-label="Choose files"]');input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  window.__s06XHR=window.XMLHttpRequest;
  window.XMLHttpRequest=class {upload={};status=507;responseText='Not enough available storage. Free space on the attachment drive, then retry.';open(_method,url){window.__s06RefusedURL=url}setRequestHeader(){}send(){queueMicrotask(()=>this.onload())}abort(){this.onabort?.()}};
 });
 const send=()=>evaluate(()=>[...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Send 1 file').click());
 await send();
 await waitFor(()=>evaluate(()=>document.querySelector('[aria-label="Application notifications"]')?.textContent.includes('Not enough available storage')&&!![...document.querySelectorAll('.pending-files button')].find(b=>b.textContent==='Send 1 file'&&!b.disabled)),'storage refusal is actionable and keeps the existing review item');
 if(files.size!==before)throw new Error('Refused upload became a stored fixture file');
 const id=await evaluate(()=>new URL(window.__s06RefusedURL).searchParams.get('id'));
 for(const theme of ['dark','light']){await evaluate(value=>{document.documentElement.dataset.theme=value;document.documentElement.classList.toggle('dark',value==='dark')},theme);fs.writeFileSync(path.join(output,'s06-storage-'+theme+'.png'),(await capture()).toPNG())}
 await evaluate(()=>{window.XMLHttpRequest=window.__s06XHR;delete window.__s06XHR});
 await send();
 await waitFor(()=>evaluate(()=>!document.querySelector('.pending-files')),'retry after storage recovery completes the original review item');
 if(messages.filter(m=>m.id===id).length!==1||files.size!==before+1)throw new Error('Retry changed the operation identity or duplicated the file');
 checks.push('S06: depth limits, cancellable folder traversal, stale-read isolation, actionable disk refusal, stable retry ID and both themes');
};
