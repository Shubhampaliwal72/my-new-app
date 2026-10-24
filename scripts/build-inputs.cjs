const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const root = path.resolve(__dirname, '..');
function inputs(kind) {
 const names=[];
 function visit(relative) {
  for(const entry of fs.readdirSync(path.join(root,relative),{withFileTypes:true})) {
   const name=path.posix.join(relative,entry.name);
   if(entry.isDirectory())visit(name);else if(!name.endsWith('_test.go'))names.push(name);
  }
 }
 if(kind==='frontend'){visit('frontend/src');visit('shared');names.push('frontend/index.html','frontend/vite.config.ts','frontend/package.json','backend-go/app-config.json');}
 else {for(const name of fs.readdirSync(path.join(root,'backend-go')))if((name.endsWith('.go')&&!name.endsWith('_test.go'))||name==='go.mod'||name==='app-config.json')names.push('backend-go/'+name);}
 const hash=crypto.createHash('sha256');
 for(const name of names.sort()){hash.update(name);hash.update(fs.readFileSync(path.join(root,name)));}
 return hash.digest('hex');
}
function binaryHash(file){return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
module.exports={inputs,binaryHash};
