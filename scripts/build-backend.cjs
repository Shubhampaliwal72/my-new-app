const cp = require('child_process');
const fs = require('fs');
const path = require('path');
const {inputs,binaryHash}=require('./build-inputs.cjs');
const directory=path.resolve(__dirname,'../backend-go');
cp.execFileSync('go', ['build', '-ldflags=-s -w', '-trimpath', '-o', 'messenger-backend.exe', './cmd/messenger'], {cwd:directory, stdio:'inherit', env:{...process.env,GOOS:'windows',GOARCH:'amd64'}});
fs.writeFileSync(path.join(directory,'build-manifest.json'),JSON.stringify({sourceHash:inputs('backend'),binaryHash:binaryHash(path.join(directory,'messenger-backend.exe'))},null,2)+'\n');
console.log('MEASURED: Windows backend built from current sources; source/binary hashes recorded.');
