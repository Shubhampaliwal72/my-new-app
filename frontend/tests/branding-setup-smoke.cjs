const fs=require('node:fs'),path=require('node:path');
module.exports={
  async setup({win,evaluate,waitFor,checks,requests,sockets,capture,output}){
    await waitFor(()=>evaluate(()=>!!document.querySelector('#setup-title')),'first launch opens branded profile and permission setup');
    if(requests.length||sockets.size)throw new Error('Renderer contacted messaging before first-run consent');
    const defaults=await evaluate(()=>({boxes:[...document.querySelectorAll('.setup-permission input')].map(input=>input.checked),disabled:document.querySelector('button[type=submit]').disabled,logo:document.querySelector('.setup-heading .brand-logo').getBoundingClientRect().width}));
    if(defaults.boxes.some(Boolean)||!defaults.disabled||defaults.logo<150||defaults.logo>220)throw new Error('Setup permission defaults or logo size are wrong: '+JSON.stringify(defaults));
    checks.push('setup starts with unchecked permissions and makes no messaging requests');
    fs.writeFileSync(path.join(output,'setup-dark.png'),(await capture()).toPNG());
    await evaluate(()=>document.querySelector('[aria-label="Switch to Light Mode"]').click());
    await waitFor(()=>evaluate(()=>getComputedStyle(document.querySelector('.brand-on-light')).display!=='none'),'light setup uses the supplied light logo');
    fs.writeFileSync(path.join(output,'setup-light.png'),(await capture()).toPNG());
    await evaluate(()=>document.querySelector('[aria-label="Switch to Dark Mode"]').click());
    await evaluate(()=>document.querySelector('input[name=displayName]').focus());await win.webContents.insertText('LAN Tester');
    if(!await evaluate(()=>document.querySelector('button[type=submit]').disabled))throw new Error('Name alone bypassed LAN permission');
    await evaluate(()=>document.querySelector('.setup-permission input').click());
    await evaluate(()=>document.querySelector('button[type=submit]').click());
    await waitFor(()=>evaluate(()=>!!document.querySelector('[aria-label="Chats"]')),'explicit LAN consent starts the messenger');
  },
  async logos({evaluate,waitFor,checks}){
    const info=await evaluate(()=>{const svg=document.querySelector('.ui-app-header .brand-logo');return{box:svg.getBoundingClientRect().toJSON(),viewBox:svg.getAttribute('viewBox'),dark:svg.querySelector('.brand-on-dark').getAttribute('href'),light:svg.querySelector('.brand-on-light').getAttribute('href'),label:svg.getAttribute('aria-label')}});
    if(info.box.width<140||info.box.width>200||info.box.height<50||!info.dark.includes('logo-dark')||!info.light.includes('logo-light')||info.viewBox!=='65 45 788 310'||!info.label)throw new Error('Header logo framing is incorrect: '+JSON.stringify(info));
    await waitFor(()=>evaluate(()=>[...document.querySelectorAll('.ui-app-header image')].filter(el=>getComputedStyle(el).display!=='none').length===1),'header shows exactly one theme-specific logo');
    checks.push('header uses original light/dark artwork at a readable framed size');
  },
};
