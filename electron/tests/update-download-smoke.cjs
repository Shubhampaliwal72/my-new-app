/** Real electron-updater + real installer bytes over isolated loopback HTTP. Never executes an installer. */
const {app}=require('electron'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.on('uncaughtException',error=>{console.error(error);app.exit(1);});
const packagedAsar=process.argv[3];
const {NsisUpdater}=require(packagedAsar?path.join(path.resolve(packagedAsar),'node_modules/electron-updater'):'electron-updater');
const updaterOut=packagedAsar?path.join(path.resolve(packagedAsar),'node_modules/electron-updater/out'):path.dirname(require.resolve('electron-updater'));
const {ElectronHttpExecutor}=require(path.join(updaterOut,'electronHttpExecutor'));
const installer=path.resolve(process.argv[2]||'');
if(!process.argv[2]||!fs.statSync(installer).isFile())throw Error('Pass the verified installer path');
const output=path.resolve(__dirname,'../../.build/update-verification');fs.mkdirSync(output,{recursive:true});
const isolated=fs.mkdtempSync(path.join(output,'run-'));app.setPath('userData',isolated);
const bytes=fs.readFileSync(installer),sha512=crypto.createHash('sha512').update(bytes).digest('base64');
let server,failed=false;
app.whenReady().then(async()=>{
  let mode='valid',requests=0,downloaded=0;
  server=http.createServer((request,response)=>{
    if(request.url.split('?')[0]==='/latest.yml'){
      const hash=mode==='corrupt'?Buffer.alloc(64).toString('base64'):sha512;
      response.setHeader('Content-Type','text/yaml');response.end(JSON.stringify({version:mode==='old'?'1.0.0':'1.0.1',files:[{url:'installer.exe',sha512:hash,size:bytes.length}],path:'installer.exe',sha512:hash,releaseDate:new Date().toISOString()}));
    }else if(request.url.split('?')[0]==='/installer.exe'){requests++;response.setHeader('Content-Length',bytes.length);response.end(bytes);}
    else{response.writeHead(404);response.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const url='http://127.0.0.1:'+server.address().port;
  const make=(name,current='1.0.0')=>{
    const directory=path.join(isolated,name);fs.mkdirSync(directory,{recursive:true});
    const config=path.join(directory,'app-update.yml');fs.writeFileSync(config,JSON.stringify({provider:'generic',url,updaterCacheDirName:name}));
    const adapter={version:current,name:'Lymora LAN',isPackaged:true,appUpdateConfigPath:config,userDataPath:directory,baseCachePath:directory,whenReady:async()=>{},relaunch:()=>{throw Error('Must not relaunch during verification')},quit:()=>{throw Error('Must not quit/install during verification')},onQuit:()=>{}};
    const updater=new NsisUpdater(null,adapter);
    // A custom AppAdapter intentionally omits the executor; use the production Electron network executor.
    updater.httpExecutor=new ElectronHttpExecutor();
    updater.setFeedURL({provider:'generic',url});
    updater.autoDownload=false;updater.autoInstallOnAppQuit=false;updater.allowDowngrade=false;updater.disableDifferentialDownload=true;updater.logger=null;
    updater.on('error',()=>{});updater.on('update-downloaded',()=>downloaded++);
    return updater;
  };
  const valid=make('valid');await valid.checkForUpdates();assert.equal(requests,0,'Checking alone never downloads');
  const files=await valid.downloadUpdate();assert.equal(downloaded,1);assert.equal(fs.statSync(files[0]).size,bytes.length);
  assert.equal(crypto.createHash('sha512').update(fs.readFileSync(files[0])).digest('base64'),sha512);
  mode='corrupt';const corrupt=make('corrupt');await corrupt.checkForUpdates();await assert.rejects(corrupt.downloadUpdate(),/checksum|sha512/i);assert.equal(downloaded,1,'Corrupt payload never reaches ready state');
  mode='old';const old=make('old','1.0.1');let noUpdate=false;old.on('update-not-available',()=>noUpdate=true);await old.checkForUpdates();assert.equal(noUpdate,true,'Older versions are not offered');
  const result={passed:true,installer:path.basename(installer),bytes:bytes.length,checks:['real updater downloads and verifies actual installer','checking alone does not download','SHA-512 mismatch rejected','older version ignored','isolated cache/user data; no installer execution']};
  fs.writeFileSync(path.join(output,'download-results.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}).catch(error=>{console.error(error);failed=true;}).finally(()=>{server?.close();app.exit(failed?1:0);});
