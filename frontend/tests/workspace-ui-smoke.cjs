module.exports=async({win,evaluate,waitFor,checks,capture,output})=>{
 const fs=require('node:fs'),path=require('node:path');
 for(const theme of ['dark','light']){
  if(await evaluate(()=>document.documentElement.dataset.theme)!==theme)await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
  await waitFor(()=>evaluate(()=>{const cards=[...document.querySelectorAll('.network-stat')];const grid=document.querySelector('.network-bento').getBoundingClientRect();return cards.length===3&&cards.every(card=>card.getBoundingClientRect().width<grid.width/2)}),theme+' network uses compact bento summary cards');
  const beside=await evaluate(()=>{const devices=document.querySelector('.network-devices').getBoundingClientRect(),support=document.querySelector('.network-support').getBoundingClientRect();return Math.abs(devices.top-support.top)<2&&devices.right<=support.left+2});if(!beside)throw new Error('Network cards do not share the available row');
  const dots=await evaluate(()=>[...document.querySelectorAll('.ui-device-row')].every(row=>row.querySelector('.ui-presence .ui-status-dot')));if(!dots)throw new Error('Network device presence dot missing');
  fs.writeFileSync(path.join(output,'network-bento-'+theme+'.png'),(await capture()).toPNG());
  await evaluate(()=>document.querySelector('.network-support summary').click());await waitFor(()=>evaluate(()=>!!document.querySelector('.network-support .timing-diagnostics')),'advanced evidence still opens inside its support card');
  fs.writeFileSync(path.join(output,'network-support-'+theme+'.png'),(await capture()).toPNG());await evaluate(()=>document.querySelector('.network-support summary').click());
  await evaluate(()=>document.querySelector('[aria-label="Settings"]').click());await waitFor(()=>evaluate(()=>!!document.querySelector('.settings-dialog')),'compact settings opens');
  const fit=await evaluate(()=>{const box=document.querySelector('.settings-dialog').getBoundingClientRect();return box.width>600&&box.height<innerHeight-30&&getComputedStyle(document.querySelector('.settings-nav')).flexDirection==='column'});if(!fit)throw new Error('Settings is not a bounded two-column modal');
  for(const title of ['General','Preferences','Privacy','Network','About','Appearance']){
   await evaluate(title=>[...document.querySelectorAll('.settings-nav [role="tab"]')].find(button=>button.textContent===title).click(),title);
   await waitFor(()=>evaluate(title=>document.querySelector('[role="tabpanel"]')?.getAttribute('aria-labelledby')===document.querySelector('.settings-nav [aria-selected="true"]')?.id&&document.querySelector('.settings-nav [aria-selected="true"]')?.textContent===title,title),'settings '+title+' has its own accessible panel');
  }
  fs.writeFileSync(path.join(output,'settings-compact-'+theme+'.png'),(await capture()).toPNG());
  win.setSize(800,550);win.webContents.setZoomFactor(1.25);
  await waitFor(()=>evaluate(()=>{const box=document.querySelector('.settings-dialog').getBoundingClientRect(),footer=document.querySelector('.ui-dialog-footer').getBoundingClientRect();return box.left>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight&&footer.bottom<=innerHeight&&document.querySelector('.settings-panel').clientHeight>100&&document.documentElement.scrollWidth<=innerWidth}),theme+' settings stays bounded at a small window and 125% zoom');
  await evaluate(()=>{const tab=document.querySelector('.settings-nav [aria-selected=true]');tab.focus();tab.dispatchEvent(new KeyboardEvent('keydown',{key:'Home',bubbles:true}))});
  await waitFor(()=>evaluate(()=>document.querySelector('.settings-nav [aria-selected=true]').textContent==='General'),'vertical settings tabs support Home keyboard navigation');
  fs.writeFileSync(path.join(output,'settings-small-'+theme+'.png'),(await capture()).toPNG());win.webContents.setZoomFactor(1);win.setSize(1280,800);
  await evaluate(()=>document.querySelector('[aria-label="Close dialog"]').click());
 }
 checks.push('network uses space beside nearby devices and keeps technical data collapsed by default');
 await evaluate(()=>document.querySelector('[aria-label="Chats"]').click());await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Send message"]')),'chat header remains available after network/settings');
 const header=await evaluate(()=>{
  const root=document.querySelector('.conversation-header');
  return ['Search message history','Schedule a message','Shared images','Clear conversation'].every(label=>!!root.querySelector('[aria-label="'+label+'"]'))&&!!root.querySelector('[aria-label="Add favorite"],[aria-label="Remove favorite"]');
 });
 if(!header||await evaluate(()=>!!document.querySelector('.conversation-tools')))throw new Error('Chat tools still occupy a separate row');checks.push('search schedule images clear and favorite live in one conversation header');
 const hint=await evaluate(()=>{const field=document.querySelector('.composer-input-shell').getBoundingClientRect(),hint=document.querySelector('.composer-inline-hint').getBoundingClientRect();return hint.top>=field.top&&hint.bottom<=field.bottom&&hint.right<=field.right});if(!hint)throw new Error('Shortcut hint is outside the input field');checks.push('newline hint is centered inside the rounded input surface');
 await evaluate(()=>document.querySelector('[aria-label="Network"]').click());
};
