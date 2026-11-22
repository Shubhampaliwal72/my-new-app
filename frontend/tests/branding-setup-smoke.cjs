const fs=require('node:fs'),path=require('node:path');
module.exports={
  async setup({win,evaluate,waitFor,checks,requests,sockets,capture,output}){
    await waitFor(()=>evaluate(()=>!!document.querySelector('#setup-title')),'first launch opens branded profile and permission setup');
    if(requests.length||sockets.size)throw new Error('Renderer contacted messaging before first-run consent');
    const defaults=await evaluate(()=>({disabled:document.querySelector('.setup-actions button[type=submit]').disabled,logo:document.querySelector('.setup-heading .brand-logo').getBoundingClientRect().width}));
    if(!defaults.disabled||defaults.logo<150||defaults.logo>220)throw new Error('Setup defaults or logo size are wrong');
    const firstStep=await evaluate(()=>{const screen=document.querySelector('.setup-screen'),card=document.querySelector('.setup-card'),form=document.querySelector('.setup-form');return{outline:getComputedStyle(document.querySelector('#setup-title')).outlineStyle,scrollHeight:screen.scrollHeight,clientHeight:screen.clientHeight,cardHeight:card.getBoundingClientRect().height,children:[...card.children].map(el=>[el.className||el.tagName,Math.round(el.getBoundingClientRect().height)]),formChildren:[...form.children].map(el=>[el.className||el.tagName,Math.round(el.getBoundingClientRect().height),[...el.children].map(child=>[child.className||child.tagName,Math.round(child.getBoundingClientRect().height)])]),freeSelected:document.querySelector('input[name=accessMode][value=free]').checked,organizationHidden:!document.querySelector('.organization-license')}});
    if(firstStep.outline!=='none')throw new Error('The programmatically focused setup heading should not show a focus rectangle');
    if(firstStep.scrollHeight>firstStep.clientHeight+1)throw new Error('First-run profile setup should fit in the initial window without scrolling: '+JSON.stringify(firstStep));
    if(!firstStep.freeSelected||!firstStep.organizationHidden)throw new Error('Free setup should be the default and organization activation should be opt-in');
    await evaluate(()=>document.querySelector('input[name=accessMode][value=organization]').click());
    await waitFor(()=>evaluate(()=>!!document.querySelector('.organization-license')),'organization choice opens code activation');
    if(!await evaluate(()=>document.querySelector('.setup-actions button[type=submit]').disabled))throw new Error('Organization setup must require a valid activation before continuing');
    await evaluate(()=>document.querySelector('input[name=accessMode][value=free]').click());
    await waitFor(()=>evaluate(()=>!document.querySelector('.organization-license')),'free choice returns to account-free setup');
    fs.writeFileSync(path.join(output,'setup-dark.png'),(await capture()).toPNG());
    await evaluate(()=>document.querySelector('[aria-label="Switch to Light Mode"]').click());
    await waitFor(()=>evaluate(()=>getComputedStyle(document.querySelector('.brand-on-light')).display!=='none'),'light setup uses the supplied light logo');
    fs.writeFileSync(path.join(output,'setup-light.png'),(await capture()).toPNG());
    await evaluate(()=>document.querySelector('[aria-label="Switch to Dark Mode"]').click());
    await evaluate(()=>document.querySelector('input[name=displayName]').focus());await win.webContents.insertText('LAN Tester');
    await evaluate(()=>document.querySelector('.profile-details summary').click());
    await evaluate(()=>document.querySelector('input[name=team]').focus());await win.webContents.insertText('Local team');
    await evaluate(()=>document.querySelector('[aria-label="leaf avatar"]').click());
    await evaluate(()=>document.querySelector('.setup-actions button[type=submit]').click());
    await waitFor(()=>evaluate(()=>document.querySelector('#setup-title')?.textContent==='Connect nearby'),'profile advances to network explanation');
    if(requests.length||sockets.size)throw new Error('Draft saving started messaging');
    if(!await evaluate(()=>document.querySelector('.setup-actions button[type=submit]').disabled))throw new Error('LAN permission must be explicit');
    await evaluate(()=>document.querySelector('input[name=lanAccess]').click());
    await evaluate(()=>document.querySelector('.setup-actions button[type=submit]').click());
    await waitFor(()=>evaluate(()=>document.querySelector('#setup-title')?.textContent==='Your preferences'),'consent advances to preferences without starting services');
    if(requests.length||sockets.size)throw new Error('Messaging started before Finish');
    if(await evaluate(()=>document.querySelector('input[name=notifications]').checked||document.querySelector('input[name=startWithWindows]').checked))throw new Error('Optional preferences were opted in');
    await evaluate(()=>document.querySelector('input[name=startWithWindows]').click());
    await evaluate(()=>[...document.querySelectorAll('button')].find(button=>button.textContent==='Choose folder').click());
    await waitFor(()=>evaluate(()=>document.querySelector('.setup-folder p')?.textContent==='downloads'),'optional folder can be selected');
    await evaluate(()=>document.querySelector('.setup-actions button[type=submit]').click());
    await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Chats"]')),'explicit completion starts the messenger');
    const saved=await evaluate(()=>window.electronAPI.getSetupStatus());
    if(!saved.completed||saved.team!=='Local team'||saved.avatarId!=='leaf'||!saved.startWithWindows||!saved.downloadDirectory)throw new Error('Onboarding choices were lost');
    checks.push('three focused steps preserve profile, consent and explicit preferences without early messaging');
  },
  async logos({evaluate,waitFor,checks}){
    const info=await evaluate(()=>{const mark=document.querySelector('.ui-app-header .brand-mark'),header=document.querySelector('.ui-app-header');return{box:mark.getBoundingClientRect().toJSON(),headerHeight:header.getBoundingClientRect().height,dark:mark.querySelector('.brand-on-dark').getAttribute('src'),light:mark.querySelector('.brand-on-light').getAttribute('src'),label:mark.getAttribute('aria-label'),name:header.querySelector('.ui-brand-name').textContent,tagline:header.querySelector('.ui-brand-tagline').textContent}});
    // Vite can deduplicate byte-identical original theme marks into one asset.
    const sameMarks=fs.readFileSync(path.resolve(__dirname,'../src/assets/brand/mark-dark.png')).equals(fs.readFileSync(path.resolve(__dirname,'../src/assets/brand/mark-light.png')));
    const originalLight=info.light.includes('mark-light')||(sameMarks&&info.light===info.dark);
    if(info.box.width!==32||info.box.height!==32||info.headerHeight!==54||!info.dark.includes('mark-dark')||!originalLight||!info.label||info.name!=='Lymora'||info.tagline!=='LAN Messenger')throw new Error('Compact header branding is incorrect: '+JSON.stringify(info));
    await waitFor(()=>evaluate(()=>[...document.querySelectorAll('.ui-app-header .brand-mark img')].filter(el=>getComputedStyle(el).display!=='none').length===1),'header shows exactly one theme-specific symbol');
    const stacked=await evaluate(()=>{const name=document.querySelector('.ui-brand-name').getBoundingClientRect(),tagline=document.querySelector('.ui-brand-tagline').getBoundingClientRect();return tagline.top>=name.bottom&&Math.abs(tagline.left-name.left)<1});
    if(!stacked)throw new Error('LAN Messenger is not aligned beneath Lymora');
    checks.push('LAN Messenger sits directly below the Lymora title beside the logo');
    checks.push('54px header uses original theme-specific symbol with a readable name and tagline');
  },
};
