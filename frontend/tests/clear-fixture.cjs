// Renderer fixture only. Real identity/TLS/durable recovery assertions live in Go.
module.exports=function({messages,broadcast,requirePaired}){
 const epoch='1'.repeat(32),operations=new Map(),boundaries=new Map();let next=0;
 const api={failNext:false,mark(message){if(!message.historyInstance)message.historyInstance=epoch+'-'+(++next);return message;}};
 const belongs=(m,peer)=>m.to===peer||m.senderPeerId===peer;
 api.route=(url,body={},method='GET')=>{
  const u=new URL(url,'http://fixture');
  if(u.pathname.startsWith('/api/messages/')&&u.searchParams.get('sync')==='true'){
   const peer=decodeURIComponent(u.pathname.slice('/api/messages/'.length));
   return {messages:messages.filter(m=>belongs(m,peer)).map(api.mark),epoch,through:String(boundaries.get(peer)||0)};
  }
  if(u.pathname!=='/api/clear')return;
  const peer=method==='GET'?u.searchParams.get('peerId'):body.peerId;
  const scope=method==='GET'?u.searchParams.get('scope'):body.scope;
  if(scope==='everyone')requirePaired(peer);
  const key=peer+'|'+scope,previous=operations.get(key);
  if(method==='GET')return previous?{...previous.view}:{requestId:'',revision:'0',scope,state:'idle',localCount:0,peerCount:0,localCleared:false,peerConfirmed:false,expiresAt:0};
  if(body.action==='prepare'){
   if(previous?.view.requestId===body.requestId)return {...previous.view};
   if(body.expectedRevision!==(previous?.view.revision||'0'))throw new Error('Clear revision changed');
   const rows=messages.filter(m=>belongs(m,peer)).map(api.mark).map(m=>m.historyInstance);
   const view={requestId:body.requestId,revision:String(Number(previous?.view.revision||0)+1),scope,state:'prepared',localCount:rows.length,peerCount:scope==='everyone'?rows.length:0,localCleared:false,peerConfirmed:false,expiresAt:Date.now()+180000};
   operations.set(key,{rows,view});return {...view};
  }
  if(!previous||previous.view.requestId!==body.requestId)throw new Error('Unknown prepared operation');
  if(!previous.view.localCleared){
   for(let i=messages.length-1;i>=0;i--)if(belongs(messages[i],peer)&&previous.rows.includes(messages[i].historyInstance))messages.splice(i,1);
   const through=previous.rows.reduce((max,row)=>Math.max(max,Number(row.split('-')[1])),boundaries.get(peer)||0);boundaries.set(peer,through);
   previous.view.localCleared=true;
   broadcast('/topic/messages/cleared',{peerId:peer,scoped:true,epoch,through:String(through)});
  }
  if(scope==='me'){previous.view.state='confirmed';return {...previous.view}}
  previous.view.state='pending';previous.view.peerConfirmed=false;
  const fail=api.failNext;api.failNext=false;
  setTimeout(()=>{previous.view.state=fail?'not-confirmed':'confirmed';previous.view.peerConfirmed=!fail},350);
  return {...previous.view};
 };
 return api;
};
