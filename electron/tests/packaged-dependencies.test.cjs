const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),asar=require('../node_modules/@electron/asar');
test('the distributed archive contains the ws runtime dependency and its implementation',()=>{
 const builds=require('../../scripts/build-state.cjs').archivedBuilds(path.resolve(__dirname,'../..')).filter(info=>(info.platform||'win')==='win').sort((a,b)=>b.buildNumber-a.buildNumber);
 const latest=builds[0];
 const archive=latest?path.resolve(__dirname,'../dist-installer',latest.channel,latest.version,'build-'+latest.buildLabel,'win-unpacked/resources/app.asar'):path.resolve(__dirname,'../dist-installer/win-unpacked/resources/app.asar');
 const files=asar.listPackage(archive).map(file=>file.replaceAll('\\','/'));
 for(const file of ['package.json','index.js','lib/websocket.js','lib/receiver.js','lib/sender.js'])assert.ok(files.includes('/node_modules/ws/'+file),'packaged runtime is missing node_modules/ws/'+file);
 const metadata=JSON.parse(asar.extractFile(archive,path.join('node_modules','ws','package.json')).toString());assert.equal(metadata.name,'ws');assert.match(metadata.version,/^8\./);
});
