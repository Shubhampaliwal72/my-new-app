module.exports=async function verifyMessageLayout({win,evaluate,waitFor,checks,messages,broadcast,peers,capture,output}){
 const fs=require('node:fs'),path=require('node:path');
 const timestamp=Date.now(),base={from:'Renderer Peer 2',to:peers[0].id,senderPeerId:peers[0].id,type:'text',status:'DELIVERED',timestamp};
 const fixtures=[
  {...base,id:'layout-incoming',body:'Hello there',outgoing:false},
  {...base,id:'layout-outgoing',body:'Hi!',outgoing:true},
  {...base,id:'layout-multiline',body:'First line\nSecond line\nThird line',outgoing:false},
  {...base,id:'layout-reply',body:'A short reply',outgoing:true,replyToMessageId:'layout-incoming'},
  {...base,id:'layout-long',body:'A longer message should wrap naturally without covering its timestamp. '.repeat(5),outgoing:false},
 ];
 messages.push(...fixtures);for(const message of fixtures)broadcast('/topic/messages',message);
 await waitFor(()=>evaluate(()=>!!document.querySelector('[data-message-id="layout-long"]')),'compact layout fixtures render');
 for(const theme of ['dark','light']){
  if(await evaluate(()=>document.documentElement.dataset.theme)!==theme)await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
  await evaluate(()=>{document.querySelector('.composer-textarea').focus();document.querySelector('[data-message-id="layout-long"]').scrollIntoView({block:'end'})});
  const geometry=await evaluate(()=>{
   const rows=['incoming','outgoing','multiline','reply','long'].map(name=>{
    const row=document.querySelector('[data-message-id="layout-'+name+'"]'),bubble=row.querySelector('.ui-message-bubble'),body=row.querySelector('.ui-message-body'),meta=row.querySelector('.ui-message-meta'),actions=row.querySelector('.message-top-actions');
    const b=bubble.getBoundingClientRect(),p=body.getBoundingClientRect(),m=meta.getBoundingClientRect(),a=actions.getBoundingClientRect();
    return {name,height:b.height,inline:Math.abs(p.bottom-m.bottom)<7,contained:m.left>=b.left&&m.right<=b.right&&m.bottom<=b.bottom&&p.right<=b.right,actionsOutside:a.right<=b.left||a.left>=b.right,absolute:getComputedStyle(actions).position==='absolute'};
   });
   const sidebar=document.querySelector('.ui-sidebar'),search=sidebar.querySelector('.ui-search'),filters=sidebar.querySelector('.ui-filters'),buttons=[...filters.children];
   return {rows,width:sidebar.getBoundingClientRect().width,round:parseFloat(getComputedStyle(search).borderRadius)>=search.clientHeight/2,filtersFit:filters.scrollWidth<=filters.clientWidth+1,singleRow:buttons.every(button=>Math.abs(button.getBoundingClientRect().top-buttons[0].getBoundingClientRect().top)<1)};
  });
  if(geometry.width!==344||!geometry.round||!geometry.filtersFit||!geometry.singleRow)throw new Error('Contact layout is cramped: '+JSON.stringify(geometry));
  if(geometry.rows.some(row=>!row.contained||!row.actionsOutside||!row.absolute)||geometry.rows.slice(0,2).some(row=>row.height>48||!row.inline))throw new Error('Message layout is congested or overlapping: '+JSON.stringify(geometry.rows));
  await evaluate(()=>document.querySelector('[data-message-id="layout-incoming"] [aria-label="Message actions"]').focus());
  await waitFor(()=>evaluate(()=>Number(getComputedStyle(document.querySelector('[data-message-id="layout-incoming"] .message-top-actions')).opacity)===1),theme+' keyboard focus reveals message actions');
  await evaluate(()=>document.querySelector('.composer-textarea').focus());
  await new Promise(resolve=>setTimeout(resolve,180));
  fs.writeFileSync(path.join(output,'compact-messages-'+theme+'.png'),(await capture()).toPNG());
 }
 checks.push('incoming and outgoing short bubbles keep time beside text; multiline, long and quoted messages keep metadata contained in both themes');
 checks.push('contact panel is 344px with a rounded search and all four counted filters visible on one line');
 if(await evaluate(()=>document.documentElement.dataset.theme)!=='dark')await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
};
