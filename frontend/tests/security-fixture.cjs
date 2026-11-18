// UI fixture only: general smoke peers start explicitly pre-paired. Security
// scenarios clear them and exercise approval. Real TLS/migration is tested in Go.
module.exports = function securityFixture({peers}) {
 const contacts=[],sessions=[];let sequence=0,readGate=null,unavailable=false;
 const remember=target=>{
  const peer=peers.find(p=>p.id===target);
  if(peer&&!contacts.some(c=>c.conversation===target&&!c.revoked))contacts.push({deviceId:'device-'+(++sequence),name:peer.displayName,conversation:target,address:target,fingerprint:'f'.repeat(64),revoked:false,verification:'paired',approvedAt:Date.now()});
 };
 peers.forEach(peer=>remember(peer.id));
 return {
  contacts,sessions,target:peers[0].id,
  setUnavailable(value){unavailable=value},
  holdNextRead(){
   let release;const promise=new Promise(resolve=>{release=resolve});
   const gate={promise,release,started:false};readGate=gate;return gate;
  },
  async read(){
   if(unavailable)throw new Error('Fixture service unavailable');
   const snapshot=structuredClone({deviceId:'self',fingerprint:'e'.repeat(64),contacts,sessions,candidates:peers});
   const gate=readGate;if(gate){readGate=null;gate.started=true;await gate.promise}
   return snapshot;
  },
  forget(){contacts.length=0;sessions.length=0},
  seedApproved(){peers.forEach(peer=>remember(peer.id))},
  replaceRequest(){const old=sessions.find(s=>s.state==='compare');if(!old)throw new Error('No comparison to replace');old.state='cancelled';sessions.push({...old,id:(++sequence).toString(16).padStart(64,'0'),comparison:'b'.repeat(64),state:'compare',expiresAt:Date.now()+120000})},
  requirePaired(target){if(!contacts.some(c=>c.conversation===target&&!c.revoked&&c.verification==='paired'))throw new Error('Pair this device on both PCs first')},
  completeRemote(){const s=sessions.find(s=>s.state==='waiting');if(!s)throw new Error('No locally confirmed pairing');s.state='paired';remember(s.address)},
  route(pathname,body,method){
   if(pathname!=='/api/security')return;
   if(method==='GET')return {deviceId:'self',fingerprint:'e'.repeat(64),contacts,sessions,candidates:peers};
   if(body.action==='pair'||body.action==='connect'){
    if(!peers.some(p=>p.id===body.target))throw new Error('Unknown device');
    if(!sessions.some(s=>s.address===body.target&&['compare','waiting'].includes(s.state)))sessions.push({id:(++sequence).toString(16).padStart(64,'0'),deviceId:'incoming-'+sequence,name:peers.find(p=>p.id===body.target).displayName,address:body.target,fingerprint:'f'.repeat(64),comparison:'a'.repeat(64),state:'compare',outgoing:true,expiresAt:Date.now()+120000});
    return {ok:true};
   }
   const session=sessions.find(s=>s.id===body.id);
   if(body.action==='confirm'){if(!session||session.state!=='compare')throw new Error('Invalid confirmation');session.state='waiting';return {ok:true}}
   if(body.action==='cancel'){if(!session)throw new Error('No request');session.state='cancelled';return {ok:true}}
   if(body.action==='block-request'){if(!session)throw new Error('No request');session.state='cancelled';contacts.push({deviceId:session.deviceId,name:session.name,conversation:'',address:session.address,fingerprint:session.fingerprint,revoked:true,verification:'legacy-unverified'});return {ok:true}}
   const contact=contacts.find(c=>c.deviceId===body.id);if(!contact)throw new Error('No saved device');
   if(body.action==='unblock')contact.revoked=false;
   else if(body.action==='revoke')contact.revoked=true;
   else if(body.action==='forget'){contact.revoked=true;contact.conversation='';contact.verification='reset';contact.approvedAt=0}
   else throw new Error('Unexpected security action');
   return {ok:true};
  }
 };
};
