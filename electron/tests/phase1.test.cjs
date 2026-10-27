const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { SetupController } = require('../dist/setupController.js');
const { readPreferences } = require('../dist/desktopPreferences.js');
const { createLocalToken, localTarget, backendRequest } = require('../dist/localAccess.js');
function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'lymora-phase1-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return { dir, file:path.join(dir,'access-preferences.json') };
}
const request = { displayName:'Test',lanAccess:true,notifications:false,team:'LAN Team',avatarId:'leaf',startWithWindows:false,downloadDirectory:null,currentStep:2 };
test('v1 completed setup migrates without resetting consent, notifications, identity, or history',t=>{
  const {dir,file}=fixture(t); const db=path.join(dir,'db.json');fs.writeFileSync(db,'{"profile":{"displayName":"Edited"},"messages":{"keep":[]}}');
  fs.writeFileSync(file,JSON.stringify({version:1,completed:true,displayName:'Original',lanAccess:true,notifications:true,completedAt:'old'}));
  const before=fs.readFileSync(db,'utf8'); const ctl=new SetupController(file,db,async()=>assert.fail('Migration must not start networking'));
  assert.equal(ctl.status().completed,true);assert.equal(ctl.status().notifications,true);assert.equal(ctl.status().version,2);
  assert.equal(ctl.status().suggestedDisplayName,'Edited');assert.equal(ctl.status().completedAt,'old');assert.equal(ctl.status().team,'');
  assert.equal(fs.readFileSync(db,'utf8'),before);assert.equal(JSON.parse(fs.readFileSync(file)).version,2);
});
test('drafts resume locally and do not apply startup or start services; final consent is required',async t=>{
  const {file}=fixture(t);const effects=[],starts=[];
  const ctl=new SetupController(file,'',async name=>starts.push(name),{startupSupported:true,setStartup:value=>effects.push(value)});
  ctl.draft({...request,lanAccess:false,currentStep:1,startWithWindows:true});
  assert.equal(readPreferences(file).currentStep,1);assert.deepEqual(starts,[]);assert.deepEqual(effects,[]);
  assert.throws(()=>ctl.authorize({...request,lanAccess:false}));
  await ctl.authorize({...request,startWithWindows:true});assert.deepEqual(starts,['Test']);assert.deepEqual(effects,[true]);
  ctl.update({team:'Changed',avatarId:'moon',notifications:true});assert.equal(ctl.status().team,'Changed');assert.equal(ctl.status().avatarId,'moon');
  assert.throws(()=>ctl.update({lanAccess:true}));assert.throws(()=>ctl.update({avatarId:'remote-image'}));
  ctl.revoke();assert.equal(ctl.status().completed,false);assert.equal(ctl.status().team,'Changed');assert.equal(effects.at(-1),false);
});
test('startup errors leave setup incomplete and retryable',async t=>{
  const {file}=fixture(t);let fail=true;const ctl=new SetupController(file,'',async()=>{}, {startupSupported:true,setStartup:()=>{if(fail)throw new Error('Windows refused')}});
  await assert.rejects(ctl.authorize({...request,startWithWindows:true}),/Windows refused/);assert.equal(readPreferences(file).completed,false);
  fail=false;await ctl.authorize({...request,startWithWindows:true});assert.equal(ctl.status().completed,true);
});
test('credentials are random and API proxy rejects escaped routes, foreign targets, and spoofed headers',()=>{
  const a=createLocalToken(),b=createLocalToken();assert.match(a,/^[a-f0-9]{64}$/);assert.notEqual(a,b);
  assert.ok(localTarget('ws://127.0.0.1:8085/ws-messenger','8085'));assert.ok(!localTarget('http://127.0.0.1:8085.evil.invalid/api','8085'));
  assert.ok(!localTarget('https://127.0.0.1:8085/api','8085'));
  for(const route of ['https://evil.invalid','//evil.invalid/api','/api/../other','/api/a\r\nInjected: 1'])assert.throws(()=>backendRequest({path:route}));
  const good=backendRequest({path:'/api/groups?peer=one',method:'POST',headers:{Authorization:'attacker',Host:'evil.invalid','Content-Type':'application/json'},body:{hello:'LAN'}});
  assert.deepEqual(good.headers,{'Content-Type':'application/json'});assert.equal(good.path,'/api/groups?peer=one');
});
