// Real Chromium fetch/WebSocket + production credential-injection helper; no LAN traffic.
const { app, BrowserWindow, session } = require('electron');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{WebSocketServer}=require('ws');
const {createLocalToken,installRendererAccess,assertTrustedIpc}=require('../dist/localAccess.js');
const root=path.resolve(__dirname,'../..'),directory=path.join(root,'.codex-backup/phase1-native');
fs.mkdirSync(directory,{recursive:true});app.setPath('userData',path.join(directory,'user-data-'+Date.now()));
app.disableHardwareAcceleration();
const page=path.join(directory,'app.html');fs.writeFileSync(page,'<!doctype html><meta charset="utf-8"><title>Local access verification</title>');
const token=createLocalToken(),seen=[];
const server=http.createServer((req,res)=>{
  if(req.url==='/foreign'){res.setHeader('Content-Type','text/html');res.end('<title>Untrusted page</title>');return;}
  const allowed=req.headers.authorization===`Bearer ${token}`;
  seen.push({path:req.url,allowed,origin:req.headers.origin||''});
  res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'null');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
  if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
  let bytes=0;req.on('data',chunk=>bytes+=chunk.length);req.on('end',()=>{res.writeHead(allowed?200:401,{'Content-Type':'application/json'});res.end(JSON.stringify({allowed,bytes}));});
});
const sockets=new WebSocketServer({noServer:true});
server.on('upgrade',(req,socket,head)=>{
  if(req.headers.authorization!==`Bearer ${token}`){socket.end('HTTP/1.1 401 Unauthorized\r\n\r\n');return;}
  sockets.handleUpgrade(req,socket,head,ws=>{seen.push({path:req.url,allowed:true,origin:req.headers.origin||''});ws.on('message',data=>ws.send(data.toString()));});
});
let win,other,consent=false;
const deadline=setTimeout(()=>{console.error('Local access native deadline exceeded');app.exit(1)},30000);
app.whenReady().then(async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=String(server.address().port);
  const owned=url=>url===pathToFileURL(page).href;
  let activePort=port;
  installRendererAccess(session.defaultSession,()=>win,owned,()=>consent,token,()=>activePort);
  win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});
  await win.loadFile(page);
  const evaluate=(window,source)=>window.webContents.executeJavaScript(source);
  const url=`http://127.0.0.1:${port}`;
  assert.equal(await evaluate(win,`fetch(${JSON.stringify(url+'/api/health')}).then(r=>r.status)`),401,'No credential before consent');
  consent=true;
  for(const route of ['/api/messages','/api/groups','/api/history','/api/diagnostics'])assert.equal(await evaluate(win,`fetch(${JSON.stringify(url+route)}).then(r=>r.status)`),200);
  const upload=await evaluate(win,`(async()=>{const form=new FormData();form.append('file',new Blob(['offline file bytes']),'example.txt');const r=await fetch(${JSON.stringify(url+'/api/files')},{method:'POST',body:form});return {status:r.status,...await r.json()}})()`);
  assert.equal(upload.status,200);assert.ok(upload.bytes>18,'Multipart bytes reached the local API');
  for(const route of ['/ws','/ws-messenger']){
    const result=await evaluate(win,`new Promise((resolve,reject)=>{const ws=new WebSocket(${JSON.stringify('ws://127.0.0.1:'+port+route)});ws.onopen=()=>ws.send('offline');ws.onmessage=e=>{resolve(e.data);ws.close()};ws.onerror=()=>reject(new Error('WebSocket refused'))})`);
    assert.equal(result,'offline');
  }
  const fallback=http.createServer((req,res)=>{res.setHeader('Access-Control-Allow-Origin',req.headers.origin||'null');res.writeHead(req.headers.authorization===`Bearer ${token}`?200:401);res.end('fallback')});
  fallback.on('upgrade',(req,socket,head)=>server.emit('upgrade',req,socket,head));
  await new Promise(resolve=>fallback.listen(0,'127.0.0.1',resolve));activePort=String(fallback.address().port);
  assert.equal(await evaluate(win,`fetch(${JSON.stringify('http://127.0.0.1:'+activePort+'/api/health')}).then(r=>r.status)`),200,'Fallback API port must receive its credential');
  assert.equal(await evaluate(win,`fetch(${JSON.stringify(url+'/api/health')}).then(r=>r.status)`),401,'Previous endpoint must no longer receive its credential');
  const fallbackWS=await evaluate(win,`new Promise((resolve,reject)=>{const ws=new WebSocket(${JSON.stringify('ws://127.0.0.1:'+activePort+'/ws-messenger')});ws.onopen=()=>ws.send('moved');ws.onmessage=e=>{resolve(e.data);ws.close()};ws.onerror=()=>reject(new Error('Fallback WS refused'))})`);
  assert.equal(fallbackWS,'moved');activePort=port;fallback.close();
  assertTrustedIpc({sender:win.webContents,senderFrame:win.webContents.mainFrame},win,owned);
  assert.throws(()=>assertTrustedIpc({sender:win.webContents,senderFrame:{url:pathToFileURL(page).href}},win,owned));
  other=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}});await other.loadFile(page);
  assert.equal(await evaluate(other,`fetch(${JSON.stringify(url+'/api/health')}).then(r=>r.status)`),401,'Other windows never receive the credential');
  await win.loadURL(url+'/foreign');
  assert.equal(await evaluate(win,`fetch('/api/health').then(r=>r.status)`),401,'Navigated pages never receive the credential');
  assert.throws(()=>assertTrustedIpc({sender:win.webContents,senderFrame:win.webContents.mainFrame},win,owned));
  assert.ok(seen.filter(row=>row.allowed).every(row=>['null','file://',''].includes(row.origin)));
  const result={passed:true,checks:['no access before consent','file-origin fetch with webSecurity enabled','messages/groups/history/diagnostics credential injection','multipart upload','both native WebSocket routes','fallback HTTP credential routing','fallback WebSocket credential routing','old endpoint credential denial','IPC sender and main-frame validation','other-window denial','navigated-page denial'],requests:seen};
  fs.writeFileSync(path.join(directory,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
  clearTimeout(deadline);win.destroy();other.destroy();for(const client of sockets.clients)client.terminate();server.close();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
