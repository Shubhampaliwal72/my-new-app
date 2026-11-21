const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {SetupController}=require('../dist/setupController.js');
function fixture(t,start){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lymora-setup-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return{dir,controller:new SetupController(path.join(dir,'access.json'),path.join(dir,'data/messengerdb.json'),start)}}
test('new setup starts no service until name and explicit LAN permission are supplied',async t=>{
 let starts=0;const{controller,dir}=fixture(t,async name=>{starts++;assert.equal(name,'A nickname')});
 assert.equal(starts,0);assert.equal(controller.status().completed,false);assert.equal(controller.status().notifications,false);
 assert.throws(()=>controller.authorize({displayName:'Name',lanAccess:false,notifications:false}));
 assert.throws(()=>controller.authorize({displayName:'',lanAccess:true,notifications:false}));assert.equal(starts,0);
 await controller.authorize({displayName:' A nickname ',lanAccess:true,notifications:false});assert.equal(starts,1);assert.equal(controller.status().completed,true);
 const saved=new SetupController(path.join(dir,'access.json'),'',async()=>{throw new Error('must not auto-start in constructor')});assert.equal(saved.status().completed,true);assert.equal(saved.status().notifications,false);
});
test('notifications are optional, restricted to the app, and revocable without touching history',async t=>{
 const{controller,dir}=fixture(t,async()=>{});fs.mkdirSync(path.join(dir,'data'));const database=path.join(dir,'data/messengerdb.json');const content=JSON.stringify({profile:{displayName:'Existing profile'},messages:{keep:['history']}});fs.writeFileSync(database,content);
 assert.equal(controller.status().suggestedDisplayName,'Existing profile');
 await controller.authorize({displayName:'Existing profile',lanAccess:true,notifications:false});assert.equal(controller.permission('notifications',true),false);assert.equal(controller.permission('clipboard-sanitized-write',true),true);assert.equal(controller.permission('clipboard-sanitized-write',false),false);
 controller.notifications(true);assert.equal(controller.permission('notifications',true),true);assert.equal(controller.permission('notifications',false),false);
 for(const permission of ['media','geolocation','contacts','clipboard-read','display-capture'])assert.equal(controller.permission(permission,true),false);
 controller.revoke();assert.equal(controller.status().completed,false);assert.equal(controller.status().lanAccess,false);assert.equal(controller.permission('notifications',true),false);assert.equal(fs.readFileSync(database,'utf8'),content);
});
test('muted conversation preferences are bounded, deduplicated and survive restart',async t=>{
 const{controller,dir}=fixture(t,async()=>{});await controller.authorize({displayName:'Name',lanAccess:true,notifications:true});
 const saved=controller.update({mutedConversationIds:['peer-a','peer-a','peer-b']});assert.deepEqual(saved.mutedConversationIds,['peer-a','peer-b']);
 const restarted=new SetupController(path.join(dir,'access.json'),'',async()=>{});assert.deepEqual(restarted.status().mutedConversationIds,['peer-a','peer-b']);
 assert.throws(()=>controller.update({mutedConversationIds:Array.from({length:501},(_,index)=>`peer-${index}`)}),/Invalid muted conversation list/);
 assert.deepEqual(controller.status().mutedConversationIds,['peer-a','peer-b']);
});
test('quiet-hours preferences validate local times and survive restart',async t=>{
 const{controller,dir}=fixture(t,async()=>{});await controller.authorize({displayName:'Name',lanAccess:true,notifications:true});
 const schedule={enabled:true,start:'22:15',end:'06:45'};assert.deepEqual(controller.update({quietHours:schedule}).quietHours,schedule);
 const restarted=new SetupController(path.join(dir,'access.json'),'',async()=>{});assert.deepEqual(restarted.status().quietHours,schedule);
 assert.throws(()=>controller.update({quietHours:{enabled:true,start:'25:00',end:'07:00'}}),/Invalid quiet-hours schedule/);
 assert.throws(()=>controller.update({quietHours:{enabled:true,start:'08:00',end:'08:00'}}),/Invalid quiet-hours schedule/);
 assert.deepEqual(controller.status().quietHours,schedule);
});
test('failed startup never marks setup complete and concurrent submissions start only once',async t=>{
 let starts=0,release;const wait=new Promise(resolve=>release=resolve);
 const{controller}=fixture(t,async()=>{starts++;await wait;throw new Error('Backend unavailable')});const request={displayName:'Name',lanAccess:true,notifications:true};
 const first=controller.authorize(request),second=controller.authorize(request);assert.equal(first,second);release();await assert.rejects(first,/Backend unavailable/);assert.equal(starts,1);assert.equal(controller.status().completed,false);
});
