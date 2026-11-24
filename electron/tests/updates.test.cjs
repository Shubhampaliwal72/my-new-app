const {test}=require('node:test'),assert=require('node:assert/strict'),{EventEmitter}=require('node:events');
const {UpdateController}=require('../dist/updates');
function fixture(supported=true) {
  const updater=new EventEmitter(),calls=[],notifications=[];
  updater.checkForUpdates=async()=>{calls.push('check');updater.emit('update-available',{version:'1.0.2',releaseNotes:'- Security and reliability fixes.'});};
  updater.downloadUpdate=async()=>{calls.push('download');updater.emit('download-progress',{percent:43});updater.emit('update-downloaded',{version:'1.0.2',releaseNotes:'- Security and reliability fixes.'});return ['verified-installer.exe'];};
  updater.quitAndInstall=(...args)=>calls.push(['install',...args]);
  const controller=new UpdateController(updater,'1.0.1',supported,version=>notifications.push(version),async()=>calls.push('backend-stopped'));
  return {updater,calls,notifications,controller};
}
test('checking never downloads or installs; duplicate calls share one operation and banner',async()=>{
  const {controller,updater,calls,notifications}=fixture();
  const a=controller.check(),b=controller.check();assert.equal(a,b);await a;
  assert.deepEqual(calls,['check']);assert.deepEqual(notifications,['1.0.2']);
  assert.deepEqual(controller.snapshot().releaseNotes,['- Security and reliability fixes.']);
  updater.emit('update-available',{version:'1.0.2'});assert.equal(notifications.length,1);
  assert.equal(controller.snapshot().phase,'available');
  assert.equal(updater.autoDownload,false);assert.equal(updater.autoInstallOnAppQuit,false);
  assert.equal(updater.allowPrerelease,false);assert.equal(updater.allowDowngrade,false);
});
test('download progress persists across subscribers; restart explicitly stops backend before launching installer once',async()=>{
  const {controller,calls}=fixture(),states=[];controller.subscribe(state=>states.push(state));
  await controller.check();const a=controller.download(),b=controller.download();assert.equal(a,b);await a;
  assert(states.some(state=>state.phase==='downloading'&&state.percent===43));
  assert.equal(controller.snapshot().phase,'downloaded');assert(!calls.some(Array.isArray));
  assert.deepEqual(controller.snapshot().releaseNotes,['- Security and reliability fixes.']);
  const install=controller.install();assert.equal(install,controller.install());await install;
  assert.deepEqual(calls,['check','download','backend-stopped',['install',false,true]]);
});
test('release notes accept updater formats, stay bounded, and discard malformed values',async()=>{
  const {controller,updater}=fixture();
  updater.checkForUpdates=async()=>updater.emit('update-available',{version:'1.0.2',releaseNotes:[{version:'1.0.2',note:'New local setup.'},{version:'1.0.1',note:'Older note.'},null,7]});
  await controller.check();
  assert.deepEqual(controller.snapshot().releaseNotes,['1.0.2: New local setup.','1.0.1: Older note.']);
  updater.emit('update-available',{version:'1.0.3',releaseNotes:'x'.repeat(5000)+'\u0000'});
  assert.equal(controller.snapshot().releaseNotes.length,1);
  assert.equal(controller.snapshot().releaseNotes[0].length,1200);
  updater.emit('update-not-available',{version:'1.0.2'});
  assert.deepEqual(controller.snapshot().releaseNotes,[]);
});
test('no installer can run before a verified download; unsupported builds do no network work',async()=>{
  for(const supported of [true,false]) {const {controller,calls}=fixture(supported);await controller.install();await controller.download();assert.deepEqual(calls,[]);}
  const {controller,calls}=fixture(false);await controller.check();assert.equal(controller.snapshot().phase,'unsupported');assert.deepEqual(calls,[]);
});
test('offline, interrupted and failed-download recovery do not claim success or install corrupt files',async()=>{
  const {controller,updater,calls}=fixture();
  updater.checkForUpdates=async()=>{throw Error('offline')};await controller.check();assert.equal(controller.snapshot().phase,'error');
  updater.emit('update-available',{version:'1.0.2'});
  updater.downloadUpdate=async()=>{throw Error('connection interrupted')};
  await controller.download();assert.equal(controller.snapshot().phase,'error');assert.deepEqual(calls,[]);
  updater.emit('update-available',{version:'1.0.2'});
  updater.downloadUpdate=async()=>{updater.emit('error',Error('sha512 checksum mismatch'));throw Error('checksum mismatch')};
  await controller.download();await controller.install();assert.equal(controller.snapshot().phase,'error');assert.deepEqual(calls,[]);
  updater.downloadUpdate=async()=>{updater.emit('update-downloaded',{version:'1.0.2'});return ['verified.exe'];};
  await controller.download();assert.equal(controller.snapshot().phase,'downloaded');
});
test('failed backend preparation never invokes the updater installer',async()=>{
  const updater=new EventEmitter(),calls=[];
  updater.checkForUpdates=async()=>updater.emit('update-available',{version:'1.0.2'});
  updater.downloadUpdate=async()=>{updater.emit('update-downloaded',{version:'1.0.2'});return ['verified-installer.exe'];};
  updater.quitAndInstall=()=>calls.push('install');
  const controller=new UpdateController(updater,'1.0.1',true,()=>{},async()=>{calls.push('stop-backend');throw Error('backend did not stop');});
  await controller.check();await controller.download();await controller.install();
  assert.equal(controller.snapshot().phase,'error');
  assert.deepEqual(calls,['stop-backend']);
});
test('latest-version result and notification failures leave in-app state usable',async()=>{
  const {controller,updater}=fixture();updater.checkForUpdates=async()=>updater.emit('update-not-available',{version:'1.0.1'});
  await controller.check();assert.equal(controller.snapshot().phase,'idle');assert.equal(controller.snapshot().version,null);assert(controller.snapshot().checkedAt);
  const isolated=new UpdateController(updater,'1.0.1',true,()=>{throw Error('Windows suppressed the banner')},async()=>{});
  updater.emit('update-available',{version:'1.0.2'});assert.equal(isolated.snapshot().phase,'available');
});
