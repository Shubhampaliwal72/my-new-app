const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
test('firewall helper emits program-scoped private-LAN rules that survive port changes',{skip:process.platform!=='win32'},()=>{
  const root=path.resolve(__dirname,'../..'),directory=path.join(root,'.codex-backup/firewall-helper-test');
  fs.mkdirSync(directory,{recursive:true});
  // These test-owned executables shadow net/netsh. No OS firewall command is run.
  const source='package main\nimport("os";"encoding/json";"path/filepath")\nfunc main(){ f,e:=os.OpenFile(os.Getenv("LYMORA_FIREWALL_TEST_LOG"),os.O_CREATE|os.O_APPEND|os.O_WRONLY,0600);if e!=nil{os.Exit(1)};defer f.Close();_ = json.NewEncoder(f).Encode(append([]string{filepath.Base(os.Args[0])},os.Args[1:]...)) }\n';
  fs.writeFileSync(path.join(directory,'main.go'),source);
  const env={...process.env,GOCACHE:path.join(root,'.build/cache/go')};
  cp.execFileSync('go',['build','-o','net.exe','main.go'],{cwd:directory,env,windowsHide:true});
  fs.copyFileSync(path.join(directory,'net.exe'),path.join(directory,'netsh.exe'));
  const image=path.join(directory,'messenger-backend.exe');fs.writeFileSync(image,'test path only');
  const log=path.join(directory,'commands.jsonl');fs.writeFileSync(log,'');
  env.PATH=directory+path.delimiter+process.env.PATH;env.LYMORA_FIREWALL_TEST_LOG=log;
  const result=cp.spawnSync('cmd.exe',['/d','/c','call',path.join(root,'fix-firewall.bat'),image],{cwd:directory,env,input:'\n',encoding:'utf8',windowsHide:true,timeout:10000});
  assert.equal(result.status,0,result.stdout+result.stderr);
  const rows=fs.readFileSync(log,'utf8').trim().split(/\r?\n/).map(row=>JSON.parse(row));
  const rules=rows.filter(row=>row.includes('add'));
  assert.equal(rules.length,2);
  for(const row of rules){assert.ok(row.includes('profile=private'));assert.ok(row.includes('remoteip=LocalSubnet'));assert.ok(row.includes('program='+image));assert.ok(!row.some(value=>value.startsWith('localport=')));assert.ok(!row.includes('profile=any'));}
});
