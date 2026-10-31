const test=require('node:test'),assert=require('node:assert/strict');
const {NotificationGate,NotificationFrames}=require('../dist/notifications.js');
function frame(message){return 'MESSAGE\ndestination:/topic/messages\n\n'+JSON.stringify(message)+'\0'}
const incoming=(id,peer)=>({id,body:'Hello 👋',from:'Remote',senderPeerId:peer,outgoing:false,status:'DELIVERED',type:'text'});
test('both directions notify once, regardless of the window or open conversation',()=>{
 for(const peer of ['192.0.2.1:8889','192.0.2.2:8889']){
  const gate=new NotificationGate();const parser=new NotificationFrames();
  const message=parser.push(frame(incoming('new-'+peer,peer)))[0];
  assert.equal(gate.decide(message),'notify');
  assert.equal(gate.decide(message),'duplicate');
  assert.equal(gate.decide({...message,id:'open-chat'}),'notify');
  assert.equal(gate.decide({...message,id:'tray'}),'notify');
 }
});
test('fragmented and combined STOMP messages preserve emoji; control, read and outgoing events never notify',()=>{
 const parser=new NotificationFrames();assert.deepEqual(parser.push('\nCONNE'),[]);assert.equal(parser.connected,false);
 parser.push('CTED\nversion:1.2\n\n\0');assert.equal(parser.connected,true);
 const text=frame(incoming('a','peer'));assert.deepEqual(parser.push(text.slice(0,25)),[]);
 assert.equal(parser.push(text.slice(25)+frame(incoming('b','peer'))).length,2);
 for(const override of [{outgoing:true},{type:'TYPING'},{type:'CLEAR_CHAT'},{status:'READ'}])assert.equal(parser.push(frame({...incoming('ignored','peer'),...override})).length,0);
 const file=parser.push(frame({...incoming('file','peer'),type:'FILE',fileAttachment:{name:'Report.pdf'}}))[0];assert.equal(file.fileAttachment.name,'Report.pdf');
});

test('group notifications use the group conversation rather than a direct-message identity',()=>{
 const parser=new NotificationFrames(),gate=new NotificationGate();
 const groupId='a'.repeat(32),message=parser.push(frame({...incoming('group-message','peer'),groupId,groupName:'Team'}))[0];
 assert.equal(message.groupId,groupId);assert.equal(message.groupName,'Team');
 assert.equal(gate.decide(message),'notify');
 assert.equal(gate.decide({...message,id:'another-message'}),'notify');
});

// Exercise the production main-process handler with an isolated Electron OS adapter.
function mainFixture(t,{focused=true,enabled=true,supported=true}={}){
 const fs=require('node:fs'),path=require('node:path'),ts=require('../node_modules/typescript'),{EventEmitter}=require('node:events');
 const source=ts.createSourceFile('main.ts',fs.readFileSync(path.join(__dirname,'../src/main.ts'),'utf8'),ts.ScriptTarget.Latest,true);
 let handler;function visit(node){if(ts.isFunctionDeclaration(node)&&node.name?.text==='handleMainProcessIncomingMessage')handler=node;ts.forEachChild(node,visit)}visit(source);assert.ok(handler,'production handler exists');
 const compiled=ts.transpileModule(handler.getText(source),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const shown=[],observations=[],badges=[],flashes=[],opened=[],activeNotifications=new Map(),activeConversation=new Set();
 class Notification extends EventEmitter{
  static isSupported(){return supported}
  constructor(options){super();this.options=options}
  show(){shown.push(this);this.emit('show')}
 }
 const dependencies={setupController:{status:()=>({completed:true,notifications:enabled})},performance,reportMainObservation:(...args)=>observations.push(args),mainWindow:{isDestroyed:()=>false,isFocused:()=>focused,isVisible:()=>true,isMinimized:()=>false,flashFrame:value=>flashes.push(value)},notificationGate:new NotificationGate(),activeConversation,app:{setBadgeCount:value=>badges.push(value)},Notification,activeNotifications,getAppIcon:()=>null,restoreAndFocusWindow:peer=>opened.push(peer),setTimeout,clearTimeout};
 const handle=new Function(...Object.keys(dependencies),'let unreadMessageCount=0;'+compiled+';return handleMainProcessIncomingMessage;')(...Object.values(dependencies));
 t.after(()=>{for(const notification of activeNotifications.values())notification.emit('close')});
 return {handle,shown,observations,badges,flashes,opened,activeConversation};
}

test('production main shows a toast on each PC for its open, focused chat without an unread badge',t=>{
 for(const peer of ['192.0.2.1:8889','192.0.2.2:8889']){
  const fixture=mainFixture(t),parser=new NotificationFrames();fixture.activeConversation.add(peer);
  for(const message of parser.push(frame(incoming('hello-'+peer,peer))))fixture.handle(message);
  for(const message of parser.push(frame(incoming('hello-'+peer,peer))))fixture.handle(message);
  assert.equal(fixture.shown.length,1);assert.equal(fixture.shown[0].options.body,'Hello 👋');
  assert.deepEqual(fixture.badges,[]);assert.deepEqual(fixture.flashes,[]);
  assert.ok(fixture.observations.some(row=>row[1]==='notification_show_requested'));
  fixture.shown[0].emit('click');assert.deepEqual(fixture.opened,[peer]);
 }
});

test('production main notifies in the background, preserves group navigation, and ignores receipts and outgoing events',t=>{
 const fixture=mainFixture(t,{focused:false}),parser=new NotificationFrames(),groupId='c'.repeat(32);
 const events=[incoming('direct','peer'),{...incoming('file','peer'),type:'FILE',fileAttachment:{name:'Report.pdf'}},{...incoming('group','peer'),groupId,groupName:'Team'},{...incoming('receipt','peer'),type:'READ_RECEIPT'},{...incoming('outgoing','peer'),outgoing:true}];
 for(const message of parser.push(events.map(frame).join('')))fixture.handle(message);
 assert.equal(fixture.shown.length,3);assert.deepEqual(fixture.badges,[1,2,3]);
 assert.equal(fixture.shown[1].options.body,'File: Report.pdf');
 fixture.shown[2].emit('click');assert.deepEqual(fixture.opened,['group:'+groupId]);
});

test('production main respects disabled notifications and exposes unsupported or failed delivery in diagnostics',t=>{
 const disabled=mainFixture(t,{enabled:false});disabled.handle(incoming('disabled','peer'));assert.equal(disabled.shown.length,0);
 assert.ok(disabled.observations.some(row=>row[1]==='notification_suppressed'&&row[3].includes('disabled')));
 const unsupported=mainFixture(t,{supported:false});unsupported.handle(incoming('unsupported','peer'));assert.equal(unsupported.shown.length,0);assert.ok(unsupported.observations.some(row=>row[1]==='notification_unsupported'));
 const failed=mainFixture(t);failed.handle(incoming('failed','peer'));failed.shown[0].emit('failed',{},'Windows rejected the toast');assert.ok(failed.observations.some(row=>row[1]==='notification_failed'&&row[3].includes('Windows rejected')));
});
