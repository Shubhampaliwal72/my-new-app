const {spawnSync}=require('node:child_process');
const path=require('node:path');
const env={...process.env};
delete env.ELECTRON_RUN_AS_NODE;
const result=spawnSync(require('../electron/node_modules/electron'),[
  path.resolve(__dirname,'../frontend/tests/electron-smoke.cjs'),
],{cwd:path.resolve(__dirname,'..'),env,stdio:'inherit',windowsHide:true,timeout:115000});
if(result.error)console.error(result.error.message);
process.exit(result.status??1);
