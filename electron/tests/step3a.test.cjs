const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
test('a seventh local backend request does not wait behind six stalled requests',async()=>{
 const source=fs.readFileSync(path.join(root,'electron/src/main.ts'),'utf8');
 const old=/const backendHttpAgent = (new http\.Agent\(\{[\s\S]*?\}\));/.exec(source);
 const agent=old?new Function('http','return '+old[1])(http):require('../dist/backendHttp.js').createBackendHttpAgent();
 const held=[],requests=[];let count=0;
 const server=http.createServer((request,response)=>{if(request.url==='/fast'){response.end('ok');return}count++;held.push(response)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const port=server.address().port;
 const get=route=>new Promise(resolve=>{const req=http.get({host:'127.0.0.1',port,path:route,agent},response=>{response.resume();response.on('end',()=>resolve(true))});req.on('error',()=>resolve(false));requests.push(req)});
 try{
  for(let i=0;i<6;i++)get('/held');const until=Date.now()+1000;while(count<6&&Date.now()<until)await new Promise(r=>setTimeout(r,1));assert.equal(count,6,'all six stalls must be established');
  const fast=await Promise.race([get('/fast'),new Promise(resolve=>setTimeout(()=>resolve(false),100))]);
  assert.equal(fast,true,'six-socket agent queued the seventh request');
 }finally{for(const response of held)response.end();for(const req of requests)req.destroy();agent.destroy();await new Promise(resolve=>server.close(resolve))}
});
test('main has no synchronous child-process calls',()=>{
 const ts=require('../node_modules/typescript');const source=ts.createSourceFile('main.ts',fs.readFileSync(path.join(root,'electron/src/main.ts'),'utf8'),ts.ScriptTarget.Latest,true);
 const found=[];function visit(node){if(ts.isCallExpression(node)&&/^(execSync|spawnSync)$/.test(node.expression.getText(source)))found.push(node.expression.getText(source)+':'+(source.getLineAndCharacterOfPosition(node.getStart()).line+1));ts.forEachChild(node,visit)}visit(source);assert.deepEqual(found,[]);
});

test('maintenance commands let the event loop process timers while the child runs',async()=>{
 const {runCommand}=require('../dist/commands.js');const start=performance.now();
 const child=runCommand('"'+process.execPath+'" -e "setTimeout(()=>{},150)"');
 await new Promise(resolve=>setTimeout(resolve,15));const elapsed=performance.now()-start;
 await child;assert.ok(elapsed<100,`event loop timer waited ${elapsed} ms for the child`);
});
