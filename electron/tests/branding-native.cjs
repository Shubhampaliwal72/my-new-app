const {app,nativeImage}=require('electron'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../..'),output=path.join(root,'.codex-backup/branding-native');fs.mkdirSync(output,{recursive:true});app.setPath('userData',path.join(output,'user-data'));
app.whenReady().then(()=>{
 const {appIcon,trayIcon}=require('../dist/icons.js'),resources=path.join(root,'electron/resources');
 const appImage=appIcon([resources]),trayImage=trayIcon([resources]);assert.equal(appImage.isEmpty(),false);assert.equal(trayImage.isEmpty(),false);
 assert.equal(trayImage.getSize().width,32);assert.ok(trayImage.getScaleFactors().includes(2),'high-density tray representation');
 const rows=[];
 for(const[name,sizes]of [['icon.ico',[16,20,24,32,48,64,128,256]],['tray-icon.ico',[16,20,24,32,40,48,64]]]){const data=fs.readFileSync(path.join(resources,name));assert.equal(data.readUInt16LE(2),1);const count=data.readUInt16LE(4);assert.equal(count,sizes.length);const measured=[];for(let i=0;i<count;i++){const at=6+i*16,size=data[at]||256,bytes=data.readUInt32LE(at+8),offset=data.readUInt32LE(at+12);measured.push(size);const image=nativeImage.createFromBuffer(data.subarray(offset,offset+bytes));assert.deepEqual(image.getSize(),{width:size,height:size});}assert.deepEqual(measured,sizes);rows.push({name,sizes:measured})}
 assert.equal(fs.readFileSync(path.join(resources,'icon.ico')).equals(fs.readFileSync(path.join(root,'frontend/public/favicon.ico'))),true);
 fs.writeFileSync(path.join(output,'app-runtime.png'),appImage.toPNG());fs.writeFileSync(path.join(output,'tray-runtime.png'),trayImage.toPNG());
 console.log(JSON.stringify({passed:true,icons:rows,applicationRuntimeSize:appImage.getSize(),trayRuntimeSize:trayImage.getSize(),trayScaleFactors:trayImage.getScaleFactors(),faviconMatches:true},null,2));app.exit(0);
}).catch(error=>{console.error(error);app.exit(1)});
