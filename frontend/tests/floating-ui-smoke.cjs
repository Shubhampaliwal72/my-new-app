module.exports=async function verifyFloatingUI({win,evaluate,waitFor,checks,capture,output}){
 const fs=require('node:fs'),path=require('node:path');
 const assertBounds=async(selector,label)=>{
  await waitFor(()=>evaluate(selector=>{const popup=document.querySelector(selector);return popup&&getComputedStyle(popup).visibility==='visible'&&popup.getBoundingClientRect().height>10},selector),label+' opens');
  const box=await evaluate(selector=>{
   const popup=document.querySelector(selector),rect=popup.getBoundingClientRect(),chat=document.querySelector('.conversation-workspace').getBoundingClientRect();
   const top=document.elementFromPoint(rect.left+rect.width/2,rect.top+Math.min(12,rect.height/2));
   return {left:rect.left,right:rect.right,top:rect.top,bottom:rect.bottom,chatLeft:chat.left,chatRight:chat.right,chatTop:chat.top,chatBottom:chat.bottom,width:innerWidth,height:innerHeight,visible:popup.contains(top),portal:popup.parentElement===document.body};
  },selector);
  if(!box.portal||!box.visible||box.left<box.chatLeft||box.right>Math.min(box.width,box.chatRight)||box.top<box.chatTop||box.bottom>Math.min(box.height,box.chatBottom))throw new Error(label+' clipped or covered: '+JSON.stringify(box));
  checks.push(label+' stays visible inside the chat while escaping scrolling ancestors');
 };
 for(const theme of ['dark','light']){
  if(await evaluate(()=>document.documentElement.dataset.theme)!==theme)await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
  await evaluate(()=>document.querySelector('[aria-label="Your profile"]').focus());
  await waitFor(()=>evaluate(()=>document.querySelector('[role="tooltip"]')?.textContent==='Your profile'),'profile tooltip opens');
  const hint=await evaluate(()=>{const popup=document.querySelector('[role="tooltip"]'),anchor=document.querySelector('[aria-label="Your profile"]');return {side:popup.dataset.side,bottom:popup.getBoundingClientRect().bottom,top:anchor.getBoundingClientRect().top}});
  if(hint.side!=='top'||hint.bottom>hint.top)throw new Error('Profile tooltip is not above avatar: '+JSON.stringify(hint));
  await evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
  await evaluate(async()=>{const row=document.querySelector('[data-message-id="incoming-fixture"]');row.scrollIntoView({block:'center'});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);row.dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true}))});
  await assertBounds('.message-action-popover',theme+' incoming message actions');
  await evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'End',bubbles:true,cancelable:true})));
  if(await evaluate(()=>document.activeElement.textContent)!=='Delete for me')throw new Error('Menu End did not focus last action');
  await evaluate(()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
  await waitFor(()=>evaluate(()=>!document.querySelector('.message-action-popover')),'Escape closes actions');
  if(!await evaluate(()=>document.activeElement.getAttribute('aria-label')==='Message actions'))throw new Error('Menu did not restore trigger focus');
  await evaluate(()=>document.querySelector('[aria-label="Attach a file"]').click());
  await assertBounds('.composer-attachment-menu',theme+' attachment options');
  await evaluate(()=>document.querySelector('.composer-textarea').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})));
  await waitFor(()=>evaluate(()=>!document.querySelector('.composer-attachment-menu')),'outside pointer closes attachment menu');
  await evaluate(()=>document.querySelector('[aria-label="Choose emoji"]').click());
  await waitFor(()=>evaluate(()=>!!document.querySelector('.composer-emoji-popup .EmojiPickerReact')),'emoji picker loads');
  await waitFor(()=>evaluate(()=>document.querySelector('.composer-emoji-popup')?.contains(document.activeElement)),'emoji picker receives keyboard focus');
  await assertBounds('.composer-emoji-popup',theme+' emoji picker');
  fs.writeFileSync(path.join(output,'floating-'+theme+'.png'),(await capture()).toPNG());
  await evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
 }
 // Smaller window and zoom: exercise actual coordinates rather than copied positioning math.
 const old=win.getSize(),zoom=win.webContents.getZoomFactor();win.setSize(980,680);win.webContents.setZoomFactor(1.2);
 try{
  // Chromium applies zoom asynchronously; its resulting scroll dismisses an open menu.
  await new Promise(resolve=>setTimeout(resolve,200));
  await evaluate(async()=>{await new Promise(requestAnimationFrame);const row=document.querySelector('[data-message-id="incoming-fixture"]');row.scrollIntoView({block:'end'});await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);row.querySelector('[aria-label="Message actions"]').click()});
  await assertBounds('.message-action-popover','zoomed message actions');
  await evaluate(()=>document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));
 }finally{win.webContents.setZoomFactor(zoom);win.setSize(...old)}
 if(await evaluate(()=>document.documentElement.dataset.theme)!=='dark')await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
 checks.push('profile tooltip stays above the avatar in both themes; action menu keyboard navigation and dismissal work');
};
