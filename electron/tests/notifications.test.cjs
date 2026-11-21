const test=require('node:test'),assert=require('node:assert/strict');
const {NotificationGate,NotificationFrames,desktopNotificationOptions,isQuietHoursActive}=require('../dist/notifications.js');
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
function mainFixture(t,{focused=true,enabled=true,supported=true,throwBadge=false,throwCreate=false,failShow=false,mutedConversationIds=[],quietHours}={}){
 const fs=require('node:fs'),path=require('node:path'),ts=require('../node_modules/typescript'),{EventEmitter}=require('node:events');
 const source=ts.createSourceFile('main.ts',fs.readFileSync(path.join(__dirname,'../src/main.ts'),'utf8'),ts.ScriptTarget.Latest,true);
 const handlers=[];function visit(node){if(ts.isFunctionDeclaration(node)&&['handleMainProcessIncomingMessage','showDesktopNotification'].includes(node.name?.text))handlers.push(node.getText(source));ts.forEachChild(node,visit)}visit(source);assert.equal(handlers.length,2,'production notification helpers exist');
 const compiled=ts.transpileModule(handlers.join('\n'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
 const shown=[],observations=[],badges=[],flashes=[],opened=[],activeNotifications=new Map(),activeConversation=new Set();
 class Notification extends EventEmitter{
  static isSupported(){return supported}
  constructor(options){super();if(throwCreate)throw new Error('Native constructor failed');this.options=options}
  show(){if(failShow){this.emit('failed',{},'Windows rejected the toast');return;}shown.push(this);this.emit('show')}
 }
 const dependencies={setupController:{status:()=>({completed:true,notifications:enabled,mutedConversationIds,quietHours})},performance,reportMainObservation:(...args)=>observations.push(args),mainWindow:{isDestroyed:()=>false,isFocused:()=>focused,isVisible:()=>true,isMinimized:()=>false,flashFrame:value=>flashes.push(value)},notificationGate:new NotificationGate(),activeConversation,app:{setBadgeCount:value=>{if(throwBadge)throw new Error('Badge failed');badges.push(value)}},Notification,activeNotifications,getAppIcon:()=>null,restoreAndFocusWindow:peer=>opened.push(peer),setTimeout,clearTimeout,desktopNotificationOptions,isQuietHoursActive,process};
 const {handle,native}=new Function(...Object.keys(dependencies),'let unreadMessageCount=0;'+compiled+';return {handle:handleMainProcessIncomingMessage,native:showDesktopNotification};')(...Object.values(dependencies));
 t.after(()=>{for(const notification of activeNotifications.values())notification.emit('close')});
 return {handle,native,shown,observations,badges,flashes,opened,activeConversation,activeNotifications};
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

test('modern Windows toasts escape chat text and preserve ordinary OS notification policy',()=>{
 const options=desktopNotificationOptions('A & B <team>','Hello "friend"\u0001\nnext line','win32');
 assert.equal(options.silent,false);
 assert.match(options.toastXml,/template="ToastGeneric"/);
 assert.match(options.toastXml,/A &amp; B &lt;team&gt;/);
 assert.match(options.toastXml,/&quot;friend&quot;/);
 assert.doesNotMatch(options.toastXml,/\u0001|scenario="(?:alarm|reminder|incomingCall)"/);
 assert.equal(desktopNotificationOptions('Title','Body','darwin').toastXml,undefined);
 assert.ok(desktopNotificationOptions('Hello 👋','Emoji 👋 and lone surrogate \ud800','win32').toastXml.includes('👋'));
 assert.ok(!desktopNotificationOptions('Title','Lone surrogate \ud800','win32').body.includes('\ud800'));
});

test('a failed taskbar update cannot prevent the message toast',t=>{
 const fixture=mainFixture(t,{focused:false,throwBadge:true});fixture.handle(incoming('badge-failure','peer'));
 assert.equal(fixture.shown.length,1);assert.ok(fixture.observations.some(row=>row[1]==='notification_badge_failed'));
});

test('native creation and delivery failures reject explicit tests and release retained notifications',async t=>{
 for(const options of [{throwCreate:true},{failShow:true}]){
  const fixture=mainFixture(t,options);
  await assert.rejects(fixture.native('test-failure','Test','Body',performance.now(),()=>{}));
  assert.equal(fixture.shown.length,0);assert.equal(fixture.activeNotifications.size,0);
  assert.ok(fixture.observations.some(row=>row[1]==='notification_failed'));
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

test('muted direct conversations suppress toast, flash and desktop badge only for that peer',t=>{
 const muted=mainFixture(t,{focused:false,mutedConversationIds:['peer-muted']});
 muted.handle(incoming('muted-message','peer-muted'));
 assert.equal(muted.shown.length,0);assert.deepEqual(muted.badges,[]);assert.deepEqual(muted.flashes,[]);
 assert.ok(muted.observations.some(row=>row[1]==='notification_suppressed'&&row[3]==='conversation notifications are muted'));
 const other=mainFixture(t,{focused:false,mutedConversationIds:['peer-muted']});
 other.handle(incoming('other-message','peer-other'));
 assert.equal(other.shown.length,1);assert.deepEqual(other.badges,[1]);
});

test('group mute and quiet hours suppress desktop alerts without affecting other conversations',t=>{
 const groupId='f'.repeat(32),group=mainFixture(t,{mutedConversationIds:['group:'+groupId]});
 group.handle({...incoming('muted-group','peer'),groupId});assert.equal(group.shown.length,0);assert.deepEqual(group.badges,[]);
 const quiet=mainFixture(t,{quietHours:{enabled:true,start:'00:00',end:'23:59'}});
 quiet.handle(incoming('quiet-hours-message','peer'));assert.equal(quiet.shown.length,0);assert.deepEqual(quiet.badges,[]);
});

test('quiet-hours interval handles daytime and overnight boundaries using the local clock',()=>{
 const day={enabled:true,start:'09:00',end:'17:00'},night={enabled:true,start:'22:00',end:'07:00'};
 const at=(hour,minute)=>new Date(2026,0,1,hour,minute);
 assert.equal(isQuietHoursActive(day,at(8,59)),false);assert.equal(isQuietHoursActive(day,at(9,0)),true);assert.equal(isQuietHoursActive(day,at(16,59)),true);assert.equal(isQuietHoursActive(day,at(17,0)),false);
 assert.equal(isQuietHoursActive(night,at(21,59)),false);assert.equal(isQuietHoursActive(night,at(22,0)),true);assert.equal(isQuietHoursActive(night,at(6,59)),true);assert.equal(isQuietHoursActive(night,at(7,0)),false);
 assert.equal(isQuietHoursActive({enabled:false,start:'22:00',end:'07:00'},at(23,0)),false);assert.equal(isQuietHoursActive({enabled:true,start:'bad',end:'07:00'},at(23,0)),false);
});
