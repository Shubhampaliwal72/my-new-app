const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const fs=require('node:fs'),path=require('node:path'),ts=require('../node_modules/typescript');
const sourceExports={};new Function('exports',ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/backendStartup.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(sourceExports);
const {waitForReady}=sourceExports;
const {matchesInstallation}=require('../dist/previousBackend.js');
function child(script){return cp.spawn(process.execPath,['-e',script],{stdio:['pipe','pipe','pipe'],windowsHide:true})}
test('readiness accepts actual child endpoint across split stdout chunks',async()=>{
  const service=child(`const row='LYMORA_READY '+JSON.stringify({httpPort:32451,tcpPort:32452,discoveryPort:18888,pid:process.pid})+String.fromCharCode(10);process.stdout.write(row.slice(0,15));setTimeout(()=>process.stdout.write(row.slice(15)),10);setTimeout(()=>{},200);`);
  const row=await waitForReady(service,2000);assert.equal(row.pid,service.pid);assert.equal(row.httpPort,32451);service.kill();
});
test('forged PID, malformed startup, storage conflict, exit and timeout remain retryable errors',async()=>{
  for(const script of [
    `console.log('LYMORA_READY '+JSON.stringify({httpPort:123,tcpPort:456,discoveryPort:8888,pid:1}));setTimeout(()=>{},100)`,
    `console.log('LYMORA_READY invalid');setTimeout(()=>{},100)`,
    `console.log('LYMORA_START_ERROR DATA_IN_USE');setTimeout(()=>{},100)`,
    `process.exit(1)`
  ]){const service=child(script);await assert.rejects(waitForReady(service,2000));service.kill()}
  const stalled=child('setInterval(()=>{},1000)');await assert.rejects(waitForReady(stalled,100),/try again/);stalled.kill();
});
test('legacy restart candidates require exact executable, user identity, valid PID and creation time',()=>{
  const executable=process.execPath;
  const row={pid:123456,executable,created:'unique-start',sid:'same-user',currentSid:'same-user'};
  assert.ok(matchesInstallation(row,executable));
  for(const patch of [{sid:'someone-else'},{executable:executable+'.other'},{pid:-1},{pid:process.pid},{created:''}])assert.ok(!matchesInstallation({...row,...patch},executable));
});
test('production readiness rejects an old plaintext binary or a mismatched device identity',async()=>{
  const expected='device-v1-'+('a'.repeat(64));
  for(const security of [{},{secureProtocol:3,deviceId:'another-device'}]){
    const service=child(`console.log('LYMORA_READY '+JSON.stringify({httpPort:32451,tcpPort:32452,discoveryPort:8888,pid:process.pid,...${JSON.stringify(security)}}));setTimeout(()=>{},200);`);
    await assert.rejects(waitForReady(service,2000,expected),/outdated or has a different device identity/);service.kill();
  }
  const service=child(`console.log('LYMORA_READY '+JSON.stringify({httpPort:32451,tcpPort:32452,discoveryPort:8888,pid:process.pid,secureProtocol:3,deviceId:'${expected}'}));setTimeout(()=>{},200);`);
  const row=await waitForReady(service,2000,expected);assert.equal(row.deviceId,expected);service.kill();
});

test('history startup failures explain non-destructive recovery instead of offering an empty history',async()=>{
  for (const [code, guidance] of [
    ['HISTORY_UNREADABLE', /preserve a copy of the data folder/],
    ['HISTORY_SCHEMA_UNSUPPORTED', /compatible Lymora version that created it/]
  ]) {
    const service=child(`console.log('LYMORA_START_ERROR ${code}');setTimeout(()=>{},200);`);
    try {
      await assert.rejects(waitForReady(service,2000), error => {
        assert.match(error.message, /original history has not been changed/);
        assert.match(error.message, guidance);
        assert.match(error.message, /docs\/history-recovery\.md/);
        assert.doesNotMatch(error.message, /Please try again|reset|delete/i);
        return true;
      });
    } finally { service.kill(); }
  }
});

test('failed trust migration reports copy-preserving recovery without suggesting a key reset',async()=>{
 const service=child(`console.log('LYMORA_START_ERROR DEVICE_TRUST_UNREADABLE');setTimeout(()=>{},200);`);
 try {await assert.rejects(waitForReady(service,2000),error=>{assert.match(error.message,/preserve a copy of the entire user-data folder/);assert.match(error.message,/do not reset device keys or downgrade/);return true})}finally{service.kill()}
});
