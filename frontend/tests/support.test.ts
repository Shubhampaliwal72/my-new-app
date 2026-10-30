import assert from 'node:assert/strict';
import test from 'node:test';
import {connectionSummary,emptyReport,prepareSupportReport,readReportDraft,validateReport} from '../src/features/support/reports';
import {supportContact} from '../src/features/support/content';

test('support diagnostics use a strict allowlist and exclude private fields and nested logs',()=>{
 const result=connectionSummary({backendReachable:true,tcpBound:true,onlinePeersCount:2,uptimeSeconds:100,udpBound:'secret',hostname:'private-host',activeIp:'192.0.2.1',token:'secret',Authorization:'Bearer secret',eventTimelines:[{body:'private chat'}],dataPath:'C:/private',allPeersCount:-4});
 assert.deepEqual(result,{available:true,backendReachable:true,tcpBound:true,onlinePeersCount:2,uptimeSeconds:100});
 assert.equal(JSON.stringify(result).includes('private'),false);
 assert.deepEqual(connectionSummary(null),{available:false});
});
test('versioned report drafts are bounded and do not load unsupported schemas or extra fields',()=>{
 assert.deepEqual(readReportDraft({schemaVersion:2,draft:{title:'old'}}),emptyReport());
 const result=readReportDraft({schemaVersion:1,draft:{title:'t'.repeat(200),details:'d'.repeat(7000),impact:'blocking',password:'never load'}});
 assert.equal(result.title.length,160);assert.equal(result.details.length,6000);assert.equal(result.impact,'blocking');assert.equal(Object.hasOwn(result,'password'),false);
 assert.ok(validateReport(emptyReport()));assert.equal(validateReport({...emptyReport(),title:'Useful title',details:'Useful details'}),null);
 assert.equal(supportContact.demo,true);assert.match(supportContact.email,/\.example$/);
});
test('preparing support reports contacts no backend unless connection collection is explicitly requested',async()=>{
 const originalFetch=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({tcpBound:true,hostname:'private-host',token:'secret'}),{headers:{'Content-Type':'application/json'}})};
 try{
  const draft={...emptyReport(),title:'A suggestion',details:'Make navigation easier'};
  const plain=await prepareSupportReport('feedback',draft,false);assert.equal(calls,0);assert.equal(plain.connection,undefined);assert.ok(plain.app.version);assert.equal(plain.kind,'feedback');
  const diagnostic=await prepareSupportReport('problem',draft,true);assert.equal(calls,1);assert.deepEqual(diagnostic.connection,{available:true,tcpBound:true});assert.equal(JSON.stringify(diagnostic).includes('secret'),false);assert.equal(JSON.stringify(diagnostic).includes('private-host'),false);
 }finally{globalThis.fetch=originalFetch}
});
