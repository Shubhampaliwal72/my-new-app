// Production renderer, isolated HTTP/STOMP fixture. Real TLS refusal is tested in Go.
module.exports=async({win,evaluate,waitFor,checks,messages,broadcast,peers,capture,output})=>{
 const fs=require('node:fs'),path=require('node:path');
 const failures=[
  ['CONNECTION_UNAVAILABLE','Could not reach this PC. Check that Lymora is open on both PCs and the local network allows the connection, then choose Retry.'],
  ['SECURE_CONNECTION_FAILED','A secure connection was not established. Check that both PCs use compatible updated Lymora builds and review pairing on both PCs, then choose Retry.'],
  ['PROTOCOL_UNCONFIRMED','Delivery was not confirmed because the acknowledgement was invalid or incompatible. Check for compatible updated Lymora builds on both PCs, then choose Retry.'],
 ];
 for(const [index,[code,reason]] of failures.entries()){
  const message={id:'compatibility-'+index,from:'me',to:peers[0].id,body:'Keep original message '+index,type:'text',outgoing:true,status:'FAILED',timestamp:Date.now(),errorCode:code,errorMessage:reason};
  messages.push(message);broadcast('/topic/messages',message);
 }
 await waitFor(()=>evaluate(()=>document.querySelectorAll('.message-failure p').length===3),'compatibility recovery text is visible without hover');
 if(await evaluate(()=>!!document.querySelector('.message-reconnect')))throw new Error('Protocol failure offered an unrelated key reset');
 for(const theme of ['dark','light']){
  await evaluate(value=>{document.documentElement.dataset.theme=value;document.documentElement.classList.toggle('dark',value==='dark')},theme);
  for(const width of [900,1200]){
   win.setSize(width,800);
   await waitFor(()=>evaluate(()=>[...document.querySelectorAll('.message-failure p')].every(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth&&el.scrollWidth<=el.clientWidth+1})),'recovery guidance wraps at '+theme+' '+width);
  }
  fs.writeFileSync(path.join(output,'s07-guidance-'+theme+'.png'),(await capture()).toPNG());
 }
 const original=messages.find(m=>m.id==='compatibility-1'),count=messages.length;
 await evaluate(()=>[...document.querySelectorAll('[data-message-id="compatibility-1"] button')].find(b=>b.textContent==='Retry').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('[data-message-id="compatibility-1"] [aria-label="Sending"]')),'explicit retry retains message and clears failure row');
 if(messages.length!==count||original.id!=='compatibility-1'||original.body!=='Keep original message 1'||original.errorCode)throw new Error('Retry changed original content or retained stale diagnosis');
 if(await evaluate(()=>!!document.querySelector('[data-message-id="compatibility-1"] .message-failure')))throw new Error('Retry retained stale guidance');
 original.status='DELIVERED';broadcast('/topic/messages',original);
 await waitFor(()=>evaluate(()=>!!document.querySelector('[data-message-id="compatibility-1"] [aria-label="Delivered"]')),'later delivery clears compatibility state');
 checks.push('S07: visible offline/secure/protocol recovery; no fabricated version or reset action; dark/light wrapping; explicit retry preserves ID/body and successful delivery clears guidance');
};
