const fs=require('fs');
const path=require('path');
const root=path.resolve(__dirname,'..');
const target=path.join(root,'electron/resources/backend');
fs.mkdirSync(target,{recursive:true});
for(const name of ['messenger-backend.exe','build-manifest.json'])fs.copyFileSync(path.join(root,'backend-go',name),path.join(target,name));
console.log('Staged current Windows backend and build manifest.');
