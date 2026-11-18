// Isolated production-renderer checks. Real trust admission remains covered by Go.
module.exports=async({win,evaluate,waitFor,checks,securityFixture,groupFixture,peers,profile,broadcast,capture,output})=>{
 const fs=require('node:fs'),path=require('node:path');
 win.webContents.debugger.attach('1.3');
 await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:true});
 const refresh=()=>evaluate(()=>window.dispatchEvent(new Event('lymora:security-refresh')));
 const state=()=>evaluate(()=>document.querySelector('.conversation-security')?.dataset.securityState);
 const clickText=text=>evaluate(text=>[...document.querySelectorAll('.security-dialog button')].find(b=>b.textContent===text&&!b.disabled).click(),text);
 const close=()=>evaluate(()=>document.querySelector('[aria-label="Close dialog"]').click());
 const target=securityFixture.target,contact=securityFixture.contacts.find(c=>c.conversation===target);
 await waitFor(async()=>await state()==='paired','header shows saved paired key');
 peers[0].status='OFFLINE';broadcast('/topic/peers',peers);
 await waitFor(()=>evaluate(()=>document.querySelector('main header')?.textContent.includes('Offline')),'presence changes independently of pairing');
 if(await state()!=='paired')throw new Error('Offline presence erased saved approval');
 peers[0].status='ONLINE';broadcast('/topic/peers',peers);
 // A real pointer/keyboard target opens the existing shared dialog.
 await evaluate(()=>document.querySelector('.conversation-security').focus());
 const focused=await evaluate(()=>({tag:document.activeElement?.tagName,classes:document.activeElement?.className,focus:document.hasFocus()}));
 if(focused.tag!=='BUTTON'||!focused.classes.includes('conversation-security'))throw new Error('Security action is not focusable: '+JSON.stringify(focused));
 await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r',unmodifiedText:'\r'});
 await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await waitFor(()=>evaluate(()=>!!document.querySelector('.security-dialog')),'keyboard opens security details');
 await waitFor(()=>evaluate(()=>document.querySelector('.security-dialog')?.textContent.includes('Codes confirmed on this PC')),'details expose saved approval date without active-session claims');
 const old=securityFixture.holdNextRead();await refresh();await waitFor(()=>old.started,'status snapshot is in flight before block');
 await clickText('Block device');
 await waitFor(()=>contact.revoked,'block uses existing protected action');
 await waitFor(async()=>await state()==='checking','approval clears while changed status is rechecked');
 const fresh=securityFixture.holdNextRead();old.release();await waitFor(()=>fresh.started,'busy refresh is queued instead of discarded');
 if(await state()==='paired')throw new Error('Stale pre-block snapshot restored approval');
 fresh.release();await waitFor(async()=>await state()==='blocked','fresh blocked state replaces invalidated snapshot');
 if(await evaluate(()=>!!document.querySelector('[aria-label="Send message"]')))throw new Error('Blocked contact can still compose');
 await clickText('Unblock device');await waitFor(async()=>await state()==='paired','unblock retains original paired-key decision');
 await close();await waitFor(()=>evaluate(()=>document.activeElement?.classList.contains('conversation-security')),'closing details restores keyboard focus');
 checks.push('S05: offline saved approval, keyboard details, stale-response discard, queued refresh, block/unblock, send gating and focus restoration');

 securityFixture.setUnavailable(true);await refresh();
 await waitFor(async()=>await state()==='unavailable','local service error does not retain paired badge');
 if(await evaluate(()=>!!document.querySelector('[aria-label="Send message"]')))throw new Error('Unavailable security status retained composer');
 securityFixture.setUnavailable(false);await refresh();await waitFor(async()=>await state()==='paired','status recovery restores actual approval');
 contact.verification='legacy-unverified';await refresh();await waitFor(async()=>await state()==='legacy','legacy key requires re-verification');
 securityFixture.sessions.push({id:'pending',address:target,deviceId:contact.deviceId,state:'waiting',expiresAt:Date.now()+60000,outgoing:true});
 await refresh();await waitFor(async()=>await state()==='pending','one-sided approval stays pending');
 securityFixture.sessions[0].expiresAt=1;await refresh();await waitFor(async()=>await state()==='expired','expired request stops presenting pending approval');
 securityFixture.sessions[0].state='failed';await refresh();await waitFor(async()=>await state()==='failed','failed pairing is distinct from approval');
 securityFixture.sessions.length=0;contact.verification='paired';await refresh();await waitFor(async()=>await state()==='paired','paired request recovery');
 await evaluate(()=>document.querySelector('[aria-label="Renderer Peer 3"]').click());
 await waitFor(()=>evaluate(()=>document.querySelector('main .conversation-title')?.textContent.includes('Renderer Peer 3')),'conversation changes target');
 const other=securityFixture.contacts.find(c=>c.conversation===peers[1].id);other.revoked=true;await refresh();
 await waitFor(async()=>await state()==='blocked','selected target uses its own saved key');
 await evaluate(()=>document.querySelector('[aria-label="Renderer Peer 2"]').click());
 await waitFor(async()=>await state()==='paired','returning target does not inherit previous blocked state');
 other.revoked=false;
 checks.push('S05: unavailable/recovery, legacy, pending, expired, failed and switched-conversation states');

 for(const theme of ['light','dark']){
  await evaluate(value=>{document.documentElement.dataset.theme=value;document.documentElement.classList.toggle('dark',value==='dark')},theme);
  for(const width of [900,1200]){
   win.setSize(width,800);
   await waitFor(()=>evaluate(()=>{const button=document.querySelector('.conversation-security'),r=button.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth}),'security indicator fits '+theme+' '+width);
   const fits=await evaluate(()=>{const header=document.querySelector('.conversation-header'),r=header.getBoundingClientRect(),actions=header.querySelector('.conversation-header-actions').getBoundingClientRect();return actions.right<=r.right+1&&header.scrollWidth<=header.clientWidth+1});
   if(!fits)throw new Error('Security header overlaps actions: '+theme+' '+width);
  }
  fs.writeFileSync(path.join(output,'s05-header-'+theme+'.png'),(await capture()).toPNG());
 }
 const group=groupFixture.route('/api/groups',{name:'Security review',members:[target]},'POST');
 group.members.find(m=>m.id===target).deviceId=contact.deviceId;
 await evaluate(()=>document.querySelector('[aria-label="Groups"]').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Open group Security review"]')),'security group loads');
 await evaluate(()=>document.querySelector('[aria-label="Open group Security review"]').click());
 await evaluate(()=>document.querySelector('main [aria-label="Group settings"]').click());
 await waitFor(()=>evaluate(()=>document.querySelector('.group-security-details')?.textContent.includes('Paired key')),'group details match the signed member key');
 if(!await evaluate(()=>document.querySelector('.group-security-details')?.textContent.includes('not MLS group encryption')))throw new Error('Group transport explanation missing');
 const savedDevice=contact.deviceId;contact.deviceId='replacement';await refresh();
 await waitFor(()=>evaluate(()=>document.querySelector('.group-security-details')?.textContent.includes('Different saved key')),'replacement pairing never approves the original signed roster');
 contact.deviceId=savedDevice;await refresh();await waitFor(()=>evaluate(()=>document.querySelector('.group-security-details')?.textContent.includes('Paired key')),'original member key restored');
 for(const theme of ['dark','light']){
  await evaluate(value=>{document.documentElement.dataset.theme=value;document.documentElement.classList.toggle('dark',value==='dark')},theme);
  win.setSize(900,800);
  await evaluate(()=>document.querySelector('.group-security-details').scrollIntoView({block:'start'}));
  const fits=await evaluate(()=>{const el=document.querySelector('.group-settings-dialog'),r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&el.scrollWidth<=el.clientWidth+1});
  if(!fits)throw new Error('Group security dialog overflows: '+theme);
  fs.writeFileSync(path.join(output,'s05-group-'+theme+'.png'),(await capture()).toPNG());
 }
 await evaluate(()=>document.querySelector('.group-security-details button').click());
 await waitFor(()=>evaluate(()=>document.querySelectorAll('[role="dialog"]').length===1&&!!document.querySelector('.security-dialog')),'member review replaces group dialog without competing focus traps');
 if(!await evaluate(()=>document.querySelector('.security-dialog')?.textContent.includes('Renderer Peer 2')))throw new Error('Group review targeted wrong key');
 await close();
 // An unknown signed key still needs an address for the existing pairing API;
 // the address is a route, never permission to change the signed membership.
 await evaluate(()=>document.querySelector('main [aria-label="Group settings"]').click());
 const index=securityFixture.contacts.indexOf(contact);securityFixture.contacts.splice(index,1);await refresh();
 await waitFor(()=>evaluate(()=>document.querySelector('.group-security-details')?.textContent.includes('Not paired')),'unknown member has no saved key approval');
 await evaluate(()=>document.querySelector('.group-security-details button').click());
 await waitFor(()=>evaluate(()=>!![...document.querySelectorAll('.security-dialog button')].find(b=>b.textContent==='Pair device')),'unknown group member opens address-scoped pairing controls');
 await clickText('Pair device');
 await waitFor(()=>evaluate(()=>!!document.querySelector('.pairing-confirm input')&&[...document.querySelectorAll('.security-dialog button')].find(b=>b.textContent==='Confirm matching code')?.disabled),'unknown member pairing requires code comparison instead of using an ID as an endpoint');
 securityFixture.contacts.splice(index,0,contact);securityFixture.sessions.length=0;await refresh();await close();
 checks.push('S05: roster key binding, honest TLS/membership limits, group-to-device dialog handoff, narrow layouts and both themes');
 win.setSize(1200,800);
 await win.webContents.debugger.sendCommand('Emulation.setFocusEmulationEnabled',{enabled:false});
 win.webContents.debugger.detach();
};
