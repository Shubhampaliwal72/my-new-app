const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),project=path.join(root,'electron');

test('installer keeps existing identity, icons and upgrade handling with opt-in data removal',()=>{
 const config=require('../package.json').build;
 assert.equal(config.appId,'in.lymora.lan');
 assert.equal(config.nsis.oneClick,false);
 assert.equal(config.nsis.allowToChangeInstallationDirectory,true);
 assert.equal(config.nsis.deleteAppDataOnUninstall,false);
 assert.equal(config.nsis.include,'scripts/installer.nsh');
 assert.equal(config.win.icon,'resources/icon.ico');
 const cleanup=fs.readFileSync(path.join(project,'scripts/uninstall-cleanup.ps1'),'utf8');
 const cacheName=require('../package.json').name.toLowerCase()+'-updater';
 assert.ok(cleanup.includes("'"+cacheName+"'"),'Updater cache cleanup must follow the package name used by electron-builder');
 assert.ok(fs.readFileSync(path.join(project,config.nsis.license),'utf8').includes('Mandatory consumer rights remain.'));
});

test('cleanup removes only owned test files and updater cache and matches exact startup/firewall targets',{skip:process.platform!=='win32'},()=>{
 const result=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'uninstall-cleanup.test.ps1')],{cwd:root,encoding:'utf8',windowsHide:true,timeout:30000});
 assert.equal(result.status,0,result.stdout+'\n'+result.stderr);
});

test('installed electron-builder templates compile installer and uninstaller customizations without running them',{skip:process.platform!=='win32'},async t=>{
 const cache=path.join(process.env.LOCALAPPDATA||'','electron-builder/Cache/nsis');
 const compiler=path.join(cache,'nsis-3.0.4.1/Bin/makensis.exe');
 const fallback=path.join(cache,'nsis-3.0.4.1/makensis.exe');
 const makensis=fs.existsSync(compiler)?compiler:fallback;
 if(!fs.existsSync(makensis)){t.skip('NSIS is not cached locally; no downloads or application build requested');return}
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'lymora-installer-syntax-'));
 try{
  const templates=path.join(project,'node_modules/app-builder-lib/templates/nsis');
  const {NsisScriptGenerator}=require('../node_modules/app-builder-lib/out/targets/nsis/nsisScriptGenerator');
  const {LangConfigurator,createAddLangsMacro,addCustomMessageFileInclude}=require('../node_modules/app-builder-lib/out/targets/nsis/nsisLang');
  const langs=new LangConfigurator({multiLanguageInstaller:false});
  let index=0;
  const fakePackager={getTempFile:async()=>path.join(dir,`messages-${index++}.nsh`)};
  fs.mkdirSync(path.join(dir,'payload'));
  fs.writeFileSync(path.join(dir,'payload/fixture.txt'),'Compile-only payload. Never execute the test fixture.');
  fs.writeFileSync(path.join(dir,'uninstaller-placeholder.exe'),'Never executed.');
  // electron-builder prepares its header concurrently: the custom include can
  // arrive before or after the plugin directory. Both orders must compile.
  for(const pluginsFirst of [false,true])for(const uninstaller of [false,true]){
   const script=new NsisScriptGenerator();
   script.include(path.join(templates,'include/StdUtils.nsh'));
   script.addIncludeDir(path.join(templates,'include'));
   script.addIncludeDir(templates);
   const addPlugins=()=>script.addPluginDir('x86-unicode',path.join(cache,'nsis-resources-3.4.1/plugins/x86-unicode'));
   if(pluginsFirst)addPlugins();
   script.flags(['updated','force-run','keep-shortcuts','no-desktop-shortcut','delete-app-data','allusers','currentuser']);
   createAddLangsMacro(script,langs);
   await addCustomMessageFileInclude('messages.yml',fakePackager,script,langs);
   await addCustomMessageFileInclude('assistedMessages.yml',fakePackager,script,langs);
   script.include(path.join(project,'scripts/installer.nsh'));
   if(!pluginsFirst)addPlugins();
   const defines={APP_ID:'in.lymora.lan',APP_GUID:'lymora-compile-fixture-only',UNINSTALL_APP_KEY:'lymora-compile-fixture-only',PRODUCT_NAME:'Lymora LAN',PRODUCT_FILENAME:'Lymora LAN',APP_FILENAME:'Lymora LAN',APP_PACKAGE_NAME:'lymoralan-desktop',APP_DESCRIPTION:'Lymora LAN',VERSION:'1.0.0',PROJECT_DIR:project,BUILD_RESOURCES_DIR:path.join(project,'resources'),SHORTCUT_NAME:'Lymora LAN',UNINSTALL_DISPLAY_NAME:'Lymora LAN',UNINSTALLER_OUT_FILE:path.join(dir,'uninstaller-placeholder.exe'),APP_BUILD_DIR:path.join(dir,'payload'),APP_64_UNPACKED_SIZE:'1'};
   const header=['Unicode true','SetCompressor zlib',`OutFile "${path.join(dir,uninstaller?'uninstaller-generator-fixture.exe':'installer-fixture.exe')}"`,...Object.entries(defines).map(([key,value])=>`!define ${key} "${value}"`),'!define allowToChangeInstallationDirectory','!define INSTALL_MODE_PER_ALL_USERS_REQUIRED',uninstaller?'!define BUILD_UNINSTALLER':'',script.build()];
   if(!uninstaller)header.push(`!macro licensePage\n!insertmacro MUI_PAGE_LICENSE "${path.join(project,'resources/license.txt')}"\n!macroend`);
   header.push(`!include "${path.join(templates,'installer.nsi')}"`);
   const source=path.join(dir,uninstaller?'uninstaller.nsi':'installer.nsi');fs.writeFileSync(source,header.join('\n'));
   const result=spawnSync(makensis,['/V2','/WX','/INPUTCHARSET','UTF8','-'],{input:header.join('\n'),cwd:templates,env:{...process.env,NSISDIR:path.join(cache,'nsis-3.0.4.1')},encoding:'utf8',windowsHide:true,timeout:45000});
   assert.equal(result.status,0,(uninstaller?'Uninstaller':'Installer')+` syntax failed (plugins ${pluginsFirst?'before':'after'} custom include):\n`+result.stdout+'\n'+result.stderr);
   // Custom code must not produce NSIS warnings (existing framework warnings are reported too).
   assert.doesNotMatch(result.stdout+result.stderr,/warning \d+:/i);
  }
 }finally{
  // Only remove the independently created fixture directory, never application files.
  assert.equal(path.dirname(dir),os.tmpdir());assert.ok(path.basename(dir).startsWith('lymora-installer-syntax-'));
  fs.rmSync(dir,{recursive:true,force:true});
 }
});
