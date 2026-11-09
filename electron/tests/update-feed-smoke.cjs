/** Read-only probe of the published GitHub feed through the packaged updater. No downloads or installs. */
const {app}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
const resources=path.resolve(process.argv[2]);
const updaterOut=path.join(resources,'app.asar/node_modules/electron-updater/out');
const {NsisUpdater}=require(path.join(updaterOut,'main'));
const {ElectronHttpExecutor}=require(path.join(updaterOut,'electronHttpExecutor'));
const output=path.resolve(__dirname,'../../.build/update-verification');fs.mkdirSync(output,{recursive:true});
const isolated=fs.mkdtempSync(path.join(output,'public-feed-'));app.setPath('userData',isolated);
let failed=false;
app.whenReady().then(async()=>{
  const results=[];
  for(const current of ['1.0.0','1.0.1']) {
    const directory=path.join(isolated,current);fs.mkdirSync(directory);
    const adapter={version:current,name:'Lymora LAN',isPackaged:true,appUpdateConfigPath:path.join(resources,'app-update.yml'),userDataPath:directory,baseCachePath:directory,whenReady:async()=>{},relaunch:()=>{throw Error('Unexpected relaunch')},quit:()=>{throw Error('Unexpected installation')},onQuit:()=>{}};
    const updater=new NsisUpdater(null,adapter);updater.httpExecutor=new ElectronHttpExecutor();updater.logger=null;updater.autoDownload=false;updater.autoInstallOnAppQuit=false;updater.allowPrerelease=false;updater.allowDowngrade=false;
    let available=false,upToDate=false;
    updater.on('error',()=>{});updater.on('update-available',()=>available=true);updater.on('update-not-available',()=>upToDate=true);
    const result=await updater.checkForUpdates();
    assert.equal(result.updateInfo.version,'1.0.1');assert.equal(available,current==='1.0.0');assert.equal(upToDate,current==='1.0.1');assert(!result.downloadPromise,'No silent download');
    results.push({installed:current,published:result.updateInfo.version,available});
  }
  const result={passed:true,scope:'Real public GitHub feed and exact packaged provider configuration; no installer execution',results};
  fs.writeFileSync(path.join(output,'public-feed-results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}).catch(error=>{console.error(error);failed=true;}).finally(()=>app.exit(failed?1:0));
