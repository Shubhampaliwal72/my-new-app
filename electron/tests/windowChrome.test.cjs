const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const ts=require('../../frontend/node_modules/typescript');
const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/windowChrome.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
const exportsObject={};new Function('exports',code)(exportsObject);
const {windowChromeOptions}=exportsObject;
test('Windows caption controls share the header and match both Ember themes',()=>{
  const css=fs.readFileSync(path.join(__dirname,'../../frontend/src/styles/themes.css'),'utf8');
  for(const mode of ['dark','light']){
    const options=windowChromeOptions('win32',mode),overlay=options.titleBarOverlay;
    const block=css.split(mode==='light'?":root, [data-theme='light'] {":"[data-theme='dark'], .dark {")[1].split('}')[0];
    assert.equal(options.titleBarStyle,'hidden');assert.equal(overlay.height,52);
    for(const [property,token]of [['color','header'],['symbolColor','text-primary']])assert.equal(overlay[property],block.match(new RegExp('--'+token+':\\s*(#[A-Fa-f0-9]+)'))[1]);
  }
});
test('caption theme rejects arbitrary IPC payloads and retains other platforms frame',()=>{
  for(const value of [null,{},[],true,'auto','#FFFFFF',1])assert.throws(()=>windowChromeOptions('win32',value),/Invalid title bar theme/);
  assert.deepEqual(windowChromeOptions('darwin','dark'),{titleBarStyle:'default'});
  assert.deepEqual(windowChromeOptions('linux','light'),{titleBarStyle:'default'});
});
