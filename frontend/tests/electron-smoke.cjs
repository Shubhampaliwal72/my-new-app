// Test-only Electron host: real production renderer + preload, isolated HTTP/STOMP fixtures.
// This does not launch Go, discover LAN peers, or test production tray/notification code.
const {app,BrowserWindow,ipcMain}=require('electron');
const http=require('node:http'),crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..'),output=path.join(root,'.codex-backup/frontend-smoke');
fs.mkdirSync(output,{recursive:true});
app.setPath('userData',path.join(output,'user-data-'+Date.now()));
app.commandLine.appendSwitch('disable-gpu');
const peers=[2,3].map(n=>({id:`192.0.2.${n}:8889`,displayName:`Renderer Peer ${n}`,hostname:`TEST-${n}`,ipAddress:`192.0.2.${n}`,tcpPort:8889,status:'ONLINE',lastSeenEpochMs:Date.now()}));
if(process.env.LYMORA_PEER_REGRESSION)peers.push({...peers[0],id:'172.20.10.4:8889',ipAddress:'172.20.10.4',status:'OFFLINE',lastSeenEpochMs:Date.now()-60000});
const profile={id:'192.0.2.1:8889',displayName:'Renderer Test',hostname:'TEST-LOCAL',ipAddress:'192.0.2.1',tcpPort:8889,status:'ONLINE',lastSeenEpochMs:Date.now()};
const files=new Map(),scheduledJobs=[];
const sockets=new Set(),messages=[],requests=[],checks=[],errors=[];
const groupFixture=require('./groups-fixture.cjs')({peers,profile,broadcast});
const sharedFixture=require('./shared-edits-fixture.cjs')({messages,groupFixture,broadcast});
const securityFixture=require('./security-fixture.cjs')({peers});
const clearFixture=require('./clear-fixture.cjs')({messages,broadcast,requirePaired:target=>securityFixture.requirePaired(target)});
const ts=require('../../frontend/node_modules/typescript');
function sourceModule(file){const result={};const code=ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('exports',code)(result);return result;}
const {windowChromeOptions}=sourceModule('electron/src/windowChrome.ts');
let win,connections=0,fixturePort=0;
let setupPreferences={...require('../../electron/dist/desktopPreferences.js').emptyPreferences(),startupSupported:true};
function route(url,body={},method="GET"){
  const pathname=new URL(url,'http://localhost').pathname;
  const sharedResponse=sharedFixture.route(pathname,body,method);if(sharedResponse!==undefined)return sharedResponse;
  const clearResponse=clearFixture.route(url,body,method);if(clearResponse!==undefined)return clearResponse;
  const securityResponse=securityFixture.route(pathname,body,method);if(securityResponse!==undefined)return securityResponse;
  const groupResponse=groupFixture.route(pathname,body,method);if(groupResponse!==undefined)return groupResponse;
  if(pathname==='/api/search'){
    const query=new URL(url,'http://localhost').searchParams,q=(query.get('q')||'').toLowerCase();
    const all=[...messages.map(message=>({conversationId:message.to,group:false,title:peers.find(peer=>peer.id===message.to)?.displayName||message.to,message})),...groupFixture.groups.flatMap(group=>(groupFixture.histories.get(group.id)||[]).map(message=>({conversationId:group.id,group:true,title:group.name,message:{...message,from:message.senderName,to:group.id}})))];const rows=all.filter(hit=>hit.message.body.toLowerCase().includes(q)&&(!query.get('conversation')||query.get('conversation')===hit.conversationId));return {results:rows.slice(Number(query.get('offset')||0),50),total:rows.length,offset:0};
  }
  if(pathname==='/api/scheduled'){if(method==='GET')return scheduledJobs;let job=scheduledJobs.find(job=>job.id===body.id);if(job)Object.assign(job,body);else{job={...body,id:body.id||crypto.randomUUID(),status:'pending'};scheduledJobs.push(job)};return job;}
  if(pathname.startsWith('/api/scheduled/')&&method==='DELETE'){const job=scheduledJobs.find(job=>job.id===pathname.split('/').at(-1));if(job)job.status='cancelled';return {success:true};}
  if(pathname==='/api/local-messages'){
    const group=body.peerId?.startsWith('group:')?body.peerId.slice(6):null;
    const list=group?groupFixture.histories.get(group)||[]:messages;
    const message=list.find(message=>message.id===body.messageId&&(group||message.to===body.peerId));
    if(method==='PUT'&&message){if((message.localEdit?.revision||0)!==(body.expectedRevision||0))throw new Error('This local copy changed; close the editor and reopen it before saving');message.localEdit={body:body.body,revision:(message.localEdit?.revision||0)+1,editedAt:Date.now()};return message.localEdit;}
    if(method==='DELETE'){if(group&&message){message.deletedAt=Date.now();message.body='';delete message.fileAttachment;}else if(message)messages.splice(messages.indexOf(message),1);return {success:true};}
  }
  if(pathname==='/api/profile'&&method==='PUT')Object.assign(profile,body);
  if(pathname==='/api/profile'||pathname==='/api/network/refresh')return {...profile,adapters:[{name:'Test adapter',ip:profile.ipAddress}],lanEngineActive:true};
  if(pathname==='/api/network/adapters')return [{name:'Test adapter',ip:profile.ipAddress}];
  if(pathname.startsWith('/api/peers'))return peers;
  if(pathname.startsWith('/api/diagnostics'))return {status:'ACTIVE',udpBound:false,tcpBound:false,ipAddress:profile.ipAddress,eventTimelines:[],clientObservations:[]};
  if(pathname==='/api/messages'){
    securityFixture.requirePaired(body.targetPeerId);
    const existing=messages.find(message=>message.id===body.id&&message.to===body.targetPeerId);
    if(existing){existing.status='SENDING';delete existing.errorMessage;delete existing.errorCode;return existing;}
    const message={...body,from:'me',to:body.targetPeerId,type:'text',outgoing:true,status:'SENDING',timestamp:Date.now()};
    clearFixture.mark(message);messages.push(message);return message;
  }
  if(pathname.endsWith('/read'))return {status:'OK'};
  if(pathname.startsWith('/api/messages/')&&method==='DELETE'){messages.length=0;return {status:'OK'};}
  if(pathname.startsWith('/api/messages/'))return messages.filter(message=>message.to===decodeURIComponent(pathname.slice('/api/messages/'.length)));
  return {status:'OK'};
}
const server=http.createServer((request,response)=>{
  // Source-renderer runs use a separate local origin; this is an isolated fixture only.
  if(request.method==='OPTIONS'){
    response.writeHead(204,{'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,PUT,DELETE,OPTIONS','Access-Control-Allow-Headers':request.headers['access-control-request-headers']||'Content-Type'});
    response.end();return;
  }
  let body='';request.on('data',data=>body+=data);request.on('end',()=>{
    const address=new URL(request.url,'http://localhost');
    if(['/api/files','/api/files/folder'].includes(address.pathname)&&request.method==='POST'){
      const filename=(address.searchParams.get('name')||/filename="([^"]+)"/.exec(body)?.[1]||'shared.txt')+(address.pathname.endsWith('/folder')?'.zip':'');
      const meta={id:crypto.randomBytes(16).toString('hex'),name:filename,size:20,type:'text/plain',sha256:'b'.repeat(64)};
      const message={id:address.searchParams.get('id'),to:address.searchParams.get('target'),from:'me',body:filename,type:'FILE',outgoing:true,status:'SENDING',timestamp:Date.now(),fileAttachment:meta};
      files.set(meta.id,Buffer.from('Shared file contents'));if(message.to.startsWith('group:')){groupFixture.route('/api/groups/'+message.to.slice(6)+'/messages',{id:message.id,body:message.body,fileAttachment:meta},'POST')}else messages.push(message);
      response.writeHead(200,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});response.end(JSON.stringify(message));
      setTimeout(()=>{message.status='DELIVERED';broadcast('/topic/messages',message)},100);return;
    }
    if(address.pathname.endsWith('/thumbnail')&&request.method==='GET'){
      response.writeHead(200,{'Content-Type':'image/png','Access-Control-Allow-Origin':'*'});response.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=','base64'));return;
    }
    if(address.pathname.startsWith('/api/files/')&&['GET','HEAD'].includes(request.method)){
      response.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment','Access-Control-Allow-Origin':'*'});response.end(files.get(address.pathname.split('/').at(-1))||Buffer.alloc(0));return;
    }
    try{const data=route(request.url,body?JSON.parse(body):{},request.method);response.writeHead(200,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});response.end(JSON.stringify(data))}
    catch(error){response.writeHead(400,{'Content-Type':'application/json','Access-Control-Allow-Origin':'*'});response.end(JSON.stringify({errorMessage:error.message}))}
  });
});
function writeFrame(socket,text){
  const data=Buffer.from(text),header=data.length<126?Buffer.from([0x81,data.length]):Buffer.from([0x81,126,data.length>>8,data.length&255]);
  socket.write(Buffer.concat([header,data]));
}
function broadcast(topic,payload){
 if(topic==='/topic/messages'&&!payload.groupId&&!['CLEAR_CHAT','TYPING','PING','PONG','READ_RECEIPT'].includes(payload.type)){clearFixture.mark(payload);if(!messages.some(m=>m.id===payload.id))messages.push(payload);}
for(const socket of sockets)if(socket.topics.has(topic))writeFrame(socket,`MESSAGE\ndestination:${topic}\n\n${JSON.stringify(payload)}\0`);}
server.on('upgrade',(request,socket)=>{
  const accept=crypto.createHash('sha1').update(request.headers['sec-websocket-key']+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');
  if(request.url==='/ws-messenger')connections++;socket.topics=new Set();sockets.add(socket);let buffer=Buffer.alloc(0);
  socket.on('close',()=>sockets.delete(socket));socket.on('error',()=>{});
  socket.on('data',data=>{
    buffer=Buffer.concat([buffer,data]);
    while(buffer.length>=2){
      let size=buffer[1]&127,offset=2;
      if(size===126){if(buffer.length<4)return;size=buffer.readUInt16BE(2);offset=4;}
      if(size===127){socket.destroy();return;}
      const masked=!!(buffer[1]&128),mask=masked?buffer.subarray(offset,offset+4):null;
      if(masked)offset+=4;if(buffer.length<offset+size)return;
      const opcode=buffer[0]&15,payload=Buffer.from(buffer.subarray(offset,offset+size));buffer=buffer.subarray(offset+size);
      if(opcode===8){socket.end();return;}if(mask)for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];
      const text=payload.toString();
      if(text.startsWith('CONNECT'))writeFrame(socket,'CONNECTED\nversion:1.2\n\n\0');
      if(text.startsWith('SUBSCRIBE'))socket.topics.add(/destination:([^\n]+)/.exec(text)?.[1]);
    }
  });
});
async function capture(){await new Promise(resolve=>setTimeout(resolve,350));return win.webContents.capturePage(undefined,{stayHidden:true,stayAwake:true});}
async function evaluate(fn,...args){return win.webContents.executeJavaScript(`(${fn.toString()})(...${JSON.stringify(args)})`);}
async function waitFor(fn,label){
  const until=Date.now()+8000;
  while(Date.now()<until){if(await fn()){checks.push(label);return;}await new Promise(resolve=>setTimeout(resolve,50));}
  throw new Error('Timed out: '+label);
}
async function finish(error){
  if(error)errors.push(error.stack||String(error));
  const result={passed:!errors.length,checks,errors,connections,electron:process.versions.electron,node:process.versions.node,mainWebSocketConstructor:typeof globalThis.WebSocket,
    scope:'Production renderer/preload with a test host and loopback HTTP/STOMP fixtures; production Go/main/tray and physical LAN are not tested.'};
  fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result,null,2));
  for(const socket of sockets)socket.destroy();server.close();app.exit(result.passed?0:1);
}
setTimeout(()=>finish(new Error('Electron renderer smoke deadline exceeded')),100000).unref();
app.whenReady().then(async()=>{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  fixturePort=server.address().port;
  const isolatedPreload=path.join(output,'preload-'+fixturePort+'.cjs');
  const preloadSource=fs.readFileSync(path.join(root,'electron/src/preload.ts'),'utf8');
  fs.writeFileSync(isolatedPreload,ts.transpileModule(preloadSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText.replaceAll('8085',String(fixturePort)));
  ipcMain.handle('set-title-bar-theme',(_event,theme)=>{
    const chrome=windowChromeOptions(process.platform,theme);if(chrome.titleBarOverlay)win.setTitleBarOverlay(chrome.titleBarOverlay);
  });
  ipcMain.handle('get-backend-endpoint',()=>({httpPort:fixturePort,tcpPort:8889,discoveryPort:8888,pid:process.pid}));
  const {UpdateController}=require('../../electron/dist/updates');
  const {EventEmitter}=require('node:events');
  const updateEngine=new EventEmitter(),updateCalls=[];
  let releaseDownload,acceptInstall=false;
  updateEngine.checkForUpdates=async()=>{updateCalls.push('check');updateEngine.emit('update-available',{version:'1.0.2'});};
  updateEngine.downloadUpdate=()=>new Promise(resolve=>{updateCalls.push('download');releaseDownload=()=>{updateEngine.emit('update-downloaded',{version:'1.0.2'});resolve(['test-only.exe']);};});
  updateEngine.quitAndInstall=()=>updateCalls.push('install');
  const updateController=new UpdateController(updateEngine,require('../../electron/package.json').version,true,()=>{},async()=>updateCalls.push('prepare'));
  updateController.subscribe(state=>win?.webContents.send('update-state',state));
  ipcMain.handle('get-update-state',()=>updateController.snapshot());
  ipcMain.handle('check-for-updates',()=>updateController.check());
  ipcMain.handle('download-update',()=>updateController.download());
  ipcMain.handle('install-update',()=>acceptInstall?updateController.install():updateController.snapshot());
  const updateFixture={progress:()=>updateEngine.emit('download-progress',{percent:42}),finish:()=>releaseDownload(),accept:()=>{acceptInstall=true;},calls:updateCalls};
  ipcMain.handle('get-app-build-info',()=>({version:require('../../electron/package.json').version,buildNumber:null,buildLabel:null,channel:'unpackaged',builtAt:null,commit:null}));
  ipcMain.handle('get-setup-status',()=>({...setupPreferences}));
  ipcMain.handle('get-license-status',()=>({active:false}));
  ipcMain.handle('save-setup-draft',(_event,request)=>{setupPreferences={...setupPreferences,...request,completed:false};return {...setupPreferences}});
  ipcMain.handle('update-local-preferences',(_event,request)=>{setupPreferences={...setupPreferences,...request};return {...setupPreferences}});
  ipcMain.handle('choose-download-directory',()=>path.join(output,'downloads'));
  ipcMain.handle('complete-setup',(_event,request)=>{if(!request.lanAccess||!request.displayName.trim())throw new Error('Explicit permission required');setupPreferences={...setupPreferences,...request,version:2,completed:true};profile.displayName=request.displayName;return setupPreferences});
  ipcMain.handle('set-notification-preference',(_event,enabled)=>{setupPreferences.notifications=enabled;return {...setupPreferences}});
  let notificationTests=0,notificationSettingsOpened=0;
  ipcMain.handle('test-desktop-notification',()=>{notificationTests++;if(notificationTests===2)throw new Error('Windows could not show the notification. Check Windows notification settings.');});
  ipcMain.handle('open-notification-settings',()=>{notificationSettingsOpened++;});
  ipcMain.handle('revoke-network-access',()=>{setupPreferences={...setupPreferences,completed:false,lanAccess:false}});
  ipcMain.on('quit-setup',()=>{});
  ipcMain.handle('invoke-backend',async(_event,{path:routePath,body,method})=>{requests.push(routePath);try{return {ok:true,status:200,data:routePath==='/api/security'&&method==='GET'?await securityFixture.read():route(routePath,body,method)}}catch(error){return {ok:false,status:400,data:{errorMessage:error.message}}}});
  for(const [name,value]of Object.entries({'get-local-ip':profile.ipAddress,'get-hostname':profile.hostname,'get-all-adapters':[{name:'Test adapter',ip:profile.ipAddress}],'get-network-interfaces':{},'get-pending-chat':null,'ping-backend':{ok:true},'get-backend-status':{isProcessRunning:true},'get-process-metrics':null,'get-diagnostics':{scope:'test-host'}}))ipcMain.handle(name,()=>value);
  win=new BrowserWindow({...windowChromeOptions(process.platform),show:false,width:1200,height:800,webPreferences:{preload:isolatedPreload,contextIsolation:true,nodeIntegration:false,sandbox:true,backgroundThrottling:false,offscreen:true}});
  win.webContents.on('console-message',(_event,level,message)=>{if(level>=3)errors.push(message);});
  win.webContents.on('render-process-gone',(_event,details)=>errors.push('Renderer exited: '+details.reason));
  if(process.env.LYMORA_RENDERER_URL) await win.loadURL(process.env.LYMORA_RENDERER_URL);
  else await win.loadFile(path.join(root,'frontend/dist/index.html'));
  await require('./branding-setup-smoke.cjs').setup({win,evaluate,waitFor,checks,requests,sockets,capture,output});
  await require('./branding-setup-smoke.cjs').logos({evaluate,waitFor,checks});
  await waitFor(()=>evaluate(()=>!!document.querySelector('[role="button"][aria-label="Renderer Peer 2"]')),'preload, IPC and peer list render');
  await waitFor(()=>[...sockets].some(socket=>socket.topics.size===6),'one STOMP subscription per topic');
  const initialConnections=connections; // React development StrictMode can mount the connection effect twice.
  if(!process.env.LYMORA_RENDERER_URL&&initialConnections!==1)throw new Error('Packaged renderer opened duplicate connections');
  await evaluate(()=>document.querySelector('[aria-label="Renderer Peer 2"]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('textarea')),'conversation opens');
  if(process.env.LYMORA_UPDATES_UI_ONLY){
    await require('./updates-ui-smoke.cjs')({win,evaluate,waitFor,checks,capture,output,fixture:updateFixture});
    await finish();return;
  }
  if(process.env.LYMORA_GROUP_MANAGEMENT_ONLY){
    await require('./group-management-smoke.cjs')({win,evaluate,waitFor,checks,groupFixture,capture,output,profile});
    await finish();return;
  }
  if(process.env.LYMORA_NOTIFICATIONS_UI_ONLY){
    await require('./notifications-ui-smoke.cjs')({evaluate,waitFor,checks,capture,output,getCalls:()=>({notificationTests,notificationSettingsOpened})});
    await finish();return;
  }
  if(process.env.LYMORA_SECURITY_RECOVERY_ONLY){
    await require('./security-smoke.cjs')({win,evaluate,waitFor,checks,securityFixture,messages,broadcast,capture,output});
    await finish();return;
  }
  if(process.env.LYMORA_S05_ONLY){
    await require('./trust-controls-smoke.cjs')({win,evaluate,waitFor,checks,securityFixture,groupFixture,peers,profile,broadcast,capture,output});
    await finish();return;
  }
  if(process.env.LYMORA_S06_ONLY){
    await require('./file-protection-smoke.cjs')({evaluate,waitFor,checks,messages,files,capture,output});
    await finish();return;
  }
  if(process.env.LYMORA_S07_ONLY){
    await require('./compatibility-smoke.cjs')({win,evaluate,waitFor,checks,messages,broadcast,peers,capture,output});
    await finish();return;
  }
  if(process.env.LYMORA_M01_ONLY){
    await require('./reply-navigation-smoke.cjs')({win,evaluate,waitFor,checks,messages,broadcast,groupFixture,peers,profile,capture,output});
    await finish();return;
  }
  if(process.env.LYMORA_M02_ONLY){
    await require('./shared-edits-smoke.cjs')({win,evaluate,waitFor,checks,messages,broadcast,groupFixture,sharedFixture,peers,profile,capture,output});
    await finish();return;
  }
  await require('./composer-layout-smoke.cjs')({win,evaluate,waitFor,checks});
  if(process.env.LYMORA_PEER_REGRESSION==='duplicates'){
    const count=await evaluate(()=>document.querySelectorAll('[role="button"][aria-label="Renderer Peer 2"]').length);
    if(count!==1)throw new Error(`Same device appears ${count} times with online/offline rows; expected one live entry`);
    checks.push('one live device entry despite stale offline address');
    await finish();return;
  }
  if(process.env.LYMORA_PEER_REGRESSION==='typing'){
    broadcast('/topic/typing',{peerId:peers[0].id,from:peers[0].displayName,senderIp:peers[0].ipAddress,isTyping:true,counter:10});
    await waitFor(()=>evaluate(()=>document.querySelector('main header')?.textContent.includes('typing')),'remote typing initially renders');
    broadcast('/topic/peers',peers);
    await new Promise(resolve=>setTimeout(resolve,200));
    if(!await evaluate(()=>document.querySelector('main header')?.textContent.includes('typing')))throw new Error('An offline alias in the peers snapshot erased the live device typing indicator');
    checks.push('offline alias refresh preserves live device typing');
    broadcast('/topic/typing',{peerId:peers[0].id,from:peers[0].displayName,isTyping:false,counter:11});
    await waitFor(()=>evaluate(()=>!document.querySelector('main header')?.textContent.includes('typing')),'remote stopped typing clears');
    await finish();return;
  }
  await evaluate(()=>document.querySelector('textarea').focus());
  await win.webContents.insertText('Renderer smoke message');
  await waitFor(()=>evaluate(()=>document.querySelector('textarea')?.value==='Renderer smoke message'),'native text input updates React state');
  await evaluate(()=>document.querySelector('[aria-label="Send message"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('textarea')?.value===''&&!!document.querySelector('main [aria-label="Sending"]')),'composer clears and SENDING remains pending');
  await win.webContents.insertText('Second pending message');
  await waitFor(()=>evaluate(()=>!document.querySelector('[aria-label="Send message"]').disabled),'composer stays sendable while an earlier message is pending');
  await evaluate(()=>document.querySelector('[aria-label="Send message"]').click());
  await waitFor(()=>messages.length===2,'a second message sends before the first completes');
  await require('./fluid-ui-smoke.cjs')({win,evaluate,waitFor,messages,checks,output,capture});
  const sent=messages[0];if(!sent)throw new Error('No send request captured');sent.status='DELIVERED';broadcast('/topic/messages',sent);
  await waitFor(()=>evaluate(()=>!!document.querySelector('main [aria-label="Delivered"]')),'WebSocket delivery advances the existing bubble');
  const incoming={id:'incoming-fixture',from:peers[0].displayName,senderPeerId:peers[0].id,to:profile.id,body:'Incoming smoke message',timestamp:Date.now(),outgoing:false,type:'text',status:'DELIVERED'};
  broadcast('/topic/messages',incoming);broadcast('/topic/messages',incoming);
  await waitFor(()=>evaluate(()=>[...document.querySelectorAll('main p')].filter(element=>element.textContent==='Incoming smoke message').length===1),'duplicate inbound event renders once');
  await require('./message-layout-smoke.cjs')({win,evaluate,waitFor,checks,messages,broadcast,peers,capture,output});
  await require('./floating-ui-smoke.cjs')({win,evaluate,waitFor,checks,capture,output});
  broadcast('/topic/typing',{peerId:peers[0].id,isTyping:true});
  await waitFor(()=>evaluate(()=>document.querySelector('main header')?.textContent.includes('typing')),'typing start renders');
  broadcast('/topic/typing',{peerId:peers[0].id,isTyping:false});
  await waitFor(()=>evaluate(()=>!document.querySelector('main header')?.textContent.includes('typing')),'typing stop clears');
  const badMessage={...sent,id:'failed-fixture',body:'Failed smoke message',status:'FAILED',errorMessage:'Test transport failure'};
  broadcast('/topic/messages',badMessage);
  await waitFor(()=>evaluate(()=>document.querySelector('main')?.textContent.includes('Not delivered')),'failed-message controls render');
  await evaluate(()=>[...document.querySelectorAll('main button')].find(button=>button.textContent==='Retry')?.click());
  await waitFor(()=>messages.some(message=>message.id==='failed-fixture'&&message.status==='SENDING'),'retry preserves original message ID');
  await new Promise(resolve=>setTimeout(resolve,350));
  fs.writeFileSync(path.join(output,'dark.png'),(await capture()).toPNG());
  await evaluate(()=>document.querySelector('[aria-label="Switch to Light Mode"]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Switch to Dark Mode"]')),'light theme renders');
  if(!await evaluate(()=>document.documentElement.dataset.theme==='light'&&getComputedStyle(document.documentElement).getPropertyValue('--bg').trim().toUpperCase()==='#FAF9F7'))throw new Error('Light CSS tokens did not follow the theme preference');
  checks.push('light theme preference and runtime CSS tokens agree');
  const themeMutation=await evaluate(async()=>{
    const root=document.documentElement;root.style.setProperty('--composer-send-bg','#4c1d95');
    const primary=document.querySelector('.composer-send');
    await new Promise(resolve=>setTimeout(resolve,300));
    const colors=[primary].map(element=>element?getComputedStyle(element).backgroundColor:null);
    root.style.removeProperty('--composer-send-bg');return colors;
  });
  if(themeMutation.some(color=>color!=='rgb(76, 29, 149)'))throw new Error('Shared primary controls did not follow the central composer-send token: '+themeMutation);
  checks.push('composer follows its runtime send-button token while the logo preserves its artwork');
  await new Promise(resolve=>setTimeout(resolve,350));
  fs.writeFileSync(path.join(output,'light.png'),(await capture()).toPNG());
  const border=await evaluate(()=>{const field=document.querySelector('textarea');field.focus();const style=getComputedStyle(field.closest('.composer-input-shell'));return {outline:style.outlineWidth,border:style.borderTopWidth,shadow:style.boxShadow};});
  if((parseFloat(border.border)<.5||parseFloat(border.border)>1.25)||!border.shadow.includes('inset'))throw new Error('Inset composer field is missing: '+JSON.stringify(border));
  checks.push('composer has one rounded input surface with its own border and keyboard focus indicator');
  await evaluate(()=>document.querySelector('[aria-label="Choose emoji"]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Emoji picker"] button[data-unified]')),'emoji library loads locally');
  await evaluate(()=>document.querySelector('[aria-label="Emoji picker"] button[data-unified]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('textarea').value),'emoji selection inserts at the composer caret');
  await evaluate(()=>{const input=document.querySelector('input[type=file]');const transfer=new DataTransfer();transfer.items.add(new File(['Shared file contents'],'shared.txt',{type:'text/plain'}));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));});
  await waitFor(()=>evaluate(()=>document.querySelector('.pending-files')?.textContent.includes('shared.txt')),'file picker opens the same review queue as drag and drop');
  if(files.size)throw new Error('Picked file sent before confirmation');
  await evaluate(()=>[...document.querySelectorAll('.pending-files button')].find(button=>button.textContent==='Send 1 file').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Download shared.txt"]')),'confirmed file upload creates an attachment card');
  const savedFile=path.join(output,'download-shared.txt');
  const downloadDone=new Promise((resolve,reject)=>win.webContents.session.once('will-download',(_event,item)=>{item.setSavePath(savedFile);item.once('done',(_event,state)=>state==='completed'?resolve():reject(new Error('Download '+state)));}));
  await evaluate(()=>document.querySelector('[aria-label="Download shared.txt"]').click());
  await Promise.race([downloadDone,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Download deadline exceeded')),5000))]);
  if(fs.readFileSync(savedFile,'utf8')!=='Shared file contents')throw new Error('Downloaded file bytes changed');
  checks.push('attachment download saves the expected bytes');
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Download shared.txt"]')?.closest('.glass-bubble-outgoing')?.querySelector('[aria-label="Delivered"]')),'file delivery receives a delivered acknowledgement');
  await waitFor(()=>evaluate(()=>!document.querySelector('.pending-files')),'file queue stays until delivery then clears');
  await require('./expansion-ui-smoke.cjs')({win,evaluate,waitFor,checks,messages,files,scheduledJobs,capture,output});
  await require('./local-actions-smoke.cjs').direct({win,evaluate,waitFor,checks,messages,broadcast});
  sent.status='READ';broadcast('/topic/messages',sent);
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Read"]')),'remote read receipt advances the bubble');
  const ticks=await evaluate(()=>{const read=document.querySelector('[aria-label="Read"]'),delivered=document.querySelector('[aria-label="Delivered"]');return {read:getComputedStyle(read).color,delivered:delivered?getComputedStyle(delivered).color:null,opacity:delivered?getComputedStyle(delivered).opacity:null};});
  if(ticks.read===ticks.delivered||!ticks.delivered||Number(ticks.opacity)!==1)throw new Error('Read and delivered ticks are visually indistinguishable');
  checks.push('delivered double ticks use a muted color and read ticks use a distinct highlight');
  fs.writeFileSync(path.join(output,'composer.png'),(await capture()).toPNG());
  await require('./durable-clear-smoke.cjs')({evaluate,waitFor,checks,messages,broadcast,peers,profile,clearFixture});
  broadcast('/topic/messages',{...sent,id:'legacy-clear',type:'CLEAR_CHAT',body:'clear',status:'SENDING'});
  await new Promise(resolve=>setTimeout(resolve,150));
  if(await evaluate(()=>!!document.querySelector('main [aria-label="Sending"]')))throw new Error('Legacy clear control rendered as a pending chat');
  checks.push('legacy CLEAR_CHAT events never render as messages');
  await evaluate(()=>document.querySelector('[aria-label="Settings"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Display name')),'simplified settings open');
  await evaluate(()=>[...document.querySelectorAll('[role="tab"]')].find(button=>button.textContent==='Preferences').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('input[name="notifications"]')&&!document.querySelector('input[name="notifications"]').disabled),'notification preference is available in Settings');
  await evaluate(()=>document.querySelector('input[name="notifications"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('input[name="notifications"]').checked===true),'notifications can be explicitly enabled after setup');
  await evaluate(()=>document.querySelector('input[name="notifications"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('input[name="notifications"]').checked===false),'notification preference can be turned off again');
  fs.writeFileSync(path.join(output,'settings.png'),(await capture()).toPNG());
  await evaluate(()=>[...document.querySelectorAll('[role="tab"]')].find(button=>button.textContent==='Appearance')?.click());
  await evaluate(()=>[...document.querySelectorAll('.ui-theme-option')].find(button=>button.textContent.includes('Dark'))?.click());
  await waitFor(()=>evaluate(()=>document.documentElement.dataset.theme==='dark'&&document.documentElement.classList.contains('dark')),'appearance settings select the explicit dark theme');
  await require('./accent-ui-smoke.cjs')({evaluate,waitFor,checks,capture,output});
  await evaluate(()=>document.querySelector('[aria-label="Close dialog"]').click());
  await new Promise(resolve=>setTimeout(resolve,200));
  fs.writeFileSync(path.join(output,'dark-chat.png'),(await capture()).toPNG());
  await evaluate(()=>document.querySelector('[aria-label="Your profile"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('How you appear')),'profile dialog opens');
  fs.writeFileSync(path.join(output,'profile.png'),(await capture()).toPNG());
  await evaluate(()=>{const input=document.querySelector('[role="dialog"] input');input.focus();input.select();});
  await win.webContents.insertText('Updated Test Name');
  await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(button=>button.textContent==='Save changes')?.click());
  await waitFor(()=>evaluate(()=>!document.querySelector('[role="dialog"]')),'profile saves successfully and closes');
  if(profile.displayName!=='Updated Test Name')throw new Error('Profile update did not reach backend');
  checks.push('profile saves the explicit display-name change');
  await evaluate(()=>{const button=document.querySelector('[aria-label="Your profile"]');button.focus();button.click();});
  await waitFor(()=>evaluate(()=>!!document.activeElement?.closest('[role="dialog"]')),'shared dialog receives keyboard focus');
  await evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  await waitFor(()=>evaluate(()=>!document.querySelector('[role="dialog"]')&&document.activeElement?.getAttribute('aria-label')==='Your profile'),'Escape closes the moved dialog and restores focus');
  await require('./groups-smoke.cjs')({win,evaluate,waitFor,checks,groupFixture,capture,output});
  await require('./support-smoke.cjs')({win,evaluate,waitFor,checks,capture,output});
  await require('./security-smoke.cjs')({win,evaluate,waitFor,checks,securityFixture,messages,broadcast,capture,output});
  await require('./ember-ui-smoke.cjs')({win,evaluate,waitFor,checks,output,capture});
  await evaluate(()=>document.querySelector('[aria-label="Network"]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('.ui-network')),'network overview opens');
  await require('./workspace-ui-smoke.cjs')({win,evaluate,waitFor,checks,capture,output});
  if(await evaluate(()=>!!document.querySelector('.ui-advanced-content')))throw new Error('Advanced diagnostics expanded by default');
  checks.push('technical diagnostics remain collapsed');
  fs.writeFileSync(path.join(output,'network.png'),(await capture()).toPNG());
  win.setSize(960,640);await waitFor(()=>evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),'resizing keeps the application within the window');
  if(connections!==initialConnections||[...sockets].filter(socket=>socket.topics.size===6).length!==1)throw new Error(`UI changes replaced or duplicated the active socket; started ${initialConnections}, got ${connections}`);
  checks.push('UI changes preserve the single socket');
  const reloaded=new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
  win.webContents.reload();await reloaded;
  await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Chats"]')&&!document.querySelector('#setup-title')),'completed setup stays complete after renderer reload');
  await waitFor(()=>connections>initialConnections&&[...sockets].filter(socket=>socket.topics.size===6).length===1,'renderer reload leaves one active replacement socket');
  await waitFor(()=>evaluate(()=>document.documentElement.dataset.accent==='blue'&&localStorage.getItem('lan_accent')==='blue'),'selected accent survives renderer reload');
  const NodeWebSocket=require(process.env.LYMORA_SMOKE_WS_PACKAGE||path.join(root,'electron/node_modules/ws'));
  const client=new NodeWebSocket(`ws://127.0.0.1:${fixturePort}/ws`);
  await new Promise((resolve,reject)=>{client.on('open',resolve);client.on('error',reject);});
  checks.push('ws package opens a connection inside Electron main without a native constructor');
  if(process.env.LYMORA_SMOKE_WS_PACKAGE)checks.push('ws loads from the distributed app.asar and opens a real connection');
  client.close();
  await finish();
}).catch(finish);
