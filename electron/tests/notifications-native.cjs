// Real local STOMP sockets and Windows notifications, using production main helpers.
// No LAN peers, private chats, application preferences or Windows settings are changed.
const {app,Notification}=require('electron');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const ts=require('../node_modules/typescript'),WebSocket=require('ws');
const {NotificationFrames,NotificationGate,desktopNotificationOptions}=require('../dist/notifications.js');
const {appIcon}=require('../dist/icons.js');
const root=path.resolve(__dirname,'../..'),output=path.join(root,'.codex-backup/notifications-native');
fs.mkdirSync(output,{recursive:true});app.setPath('userData',path.join(output,'user-data'));
const deadline=setTimeout(()=>{console.error('Native notification test timed out');app.exit(1)},20000);
app.whenReady().then(async()=>{
 app.setAppUserModelId('in.lymora.lan');
 assert.equal(Notification.isSupported(),true);
 const source=ts.createSourceFile('main.ts',fs.readFileSync(path.join(root,'electron/src/main.ts'),'utf8'),ts.ScriptTarget.Latest,true);
 const helpers=[];
 function visit(node){if(ts.isFunctionDeclaration(node)&&['connectMainWebSocket','handleMainProcessIncomingMessage','showDesktopNotification'].includes(node.name?.text))helpers.push(node.getText(source));ts.forEachChild(node,visit)}visit(source);
 assert.equal(helpers.length,3);
 const compiled=ts.transpileModule(helpers.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const rows=[],sockets=[],fixtures=[];
 for(const direction of ['PC1 to PC2','PC2 to PC1']){
  const server=new WebSocket.WebSocketServer({host:'127.0.0.1',port:0});sockets.push(server);
  await new Promise(resolve=>server.once('listening',resolve));
  let subscribed=false;
  const message={id:direction,from:'Lymora notification check',body:'Testing '+direction,displayName:'Lymora notification check',senderPeerId:'test-peer',outgoing:false,status:'DELIVERED',type:'text'};
  server.on('connection',(ws,request)=>{
   assert.equal(request.headers.authorization,'Bearer isolated-test-token');
   ws.on('message',data=>{
    const frame=data.toString();
    if(frame.startsWith('CONNECT\n'))ws.send('CONNECTED\nversion:1.2\n\n\0');
    if(frame.startsWith('SUBSCRIBE\n')){
     subscribed=true;const encode=row=>'MESSAGE\ndestination:/topic/messages\n\n'+JSON.stringify(row)+'\0';
     ws.send(encode(message)+encode(message)+encode({...message,id:'outgoing',outgoing:true})+encode({...message,id:'receipt',type:'READ_RECEIPT'}));
    }
   });
  });
  let shown=0;
  const deps={isQuitting:false,setupController:{status:()=>({lanAccess:true,completed:true,notifications:true})},BACKEND_PORT:String(server.address().port),authorization:{Authorization:'Bearer isolated-test-token'},WebSocket,NotificationFrames,NotificationGate,Notification,desktopNotificationOptions,process,performance,setTimeout,clearTimeout,setInterval,clearInterval,
   notificationDiagnostics:{webSocket:{state:'not-started',lastError:''}},writeLaunchLog:()=>{},mainWindow:null,notificationGate:new NotificationGate(),activeConversation:new Set(),app:{setBadgeCount:()=>{}},activeNotifications:new Map(),getAppIcon:()=>appIcon([path.join(root,'electron/resources')]),restoreAndFocusWindow:()=>{},reportMainObservation:(id,stage,_start,detail)=>{rows.push({direction,id,stage,detail});if(stage==='notification_shown')shown++;if(stage==='notification_failed')throw new Error(detail)}};
  const fixture=new Function(...Object.keys(deps),'let mainWs=null,mainWsReconnect=null,unreadMessageCount=0;'+compiled+';return {start:connectMainWebSocket,stop:()=>{isQuitting=true;clearTimeout(mainWsReconnect);mainWs?.terminate();for(const n of activeNotifications.values())n.emit("close")}};')(...Object.values(deps));fixtures.push(fixture);fixture.start();
  const until=Date.now()+6000;
  while(shown<1&&Date.now()<until)await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(subscribed,true,'Real STOMP subscription established');assert.equal(shown,1,'Windows accepted one notification for the incoming message');
  assert.equal(rows.filter(row=>row.direction===direction&&row.stage==='notification_show_requested').length,1,'Duplicate/outgoing/receipt frames did not generate more toasts');
 }
 for(const fixture of fixtures)fixture.stop();
 for(const server of sockets){for(const ws of server.clients)ws.terminate();await new Promise(resolve=>server.close(resolve))}
 const result={passed:true,directions:2,notificationsAccepted:2,limitation:'Windows show events confirm acceptance, not visible banners. Physical PCs and Windows banner/Do not disturb settings are not emulated.',rows};
 fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));clearTimeout(deadline);app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
