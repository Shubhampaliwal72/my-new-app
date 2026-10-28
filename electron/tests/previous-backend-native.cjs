// Controlled helper process, not the installed messenger or any user's service.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {previousBackends,stopConfirmedPrevious}=require('../dist/previousBackend.js');
const directory=path.resolve(__dirname,'../../.codex-backup/previous-service-test');
fs.mkdirSync(directory,{recursive:true});const image=path.join(directory,'messenger-backend.exe');
fs.copyFileSync(process.execPath,image);
const owned=cp.spawn(image,['-e','setInterval(()=>{},1000)'],{stdio:'ignore',windowsHide:true});
(async()=>{
  try{
    await new Promise((resolve,reject)=>{owned.once('spawn',resolve);owned.once('error',reject)});
    const candidates=await previousBackends(image);const candidate=candidates.find(row=>row.pid===owned.pid);
    assert.ok(candidate,'Exact helper executable and current user must be identified');
    assert.equal((await previousBackends(image+'.different')).length,0,'Foreign paths must not match');
    const exited=new Promise(resolve=>owned.once('exit',resolve));
    await stopConfirmedPrevious(candidate,image);await exited;
    console.log(JSON.stringify({passed:true,checks:['OS-reported executable path','same-user ownership','creation-time recheck','foreign executable rejection','targeted stop of test-owned PID']},null,2));
  }finally{if(owned.exitCode===null)owned.kill();}
})().catch(error=>{console.error(error);process.exitCode=1});
