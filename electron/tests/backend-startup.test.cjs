const test=require('node:test'),assert=require('node:assert/strict'),cp=require('node:child_process');
const {waitForReady}=require('../dist/backendStartup.js');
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
