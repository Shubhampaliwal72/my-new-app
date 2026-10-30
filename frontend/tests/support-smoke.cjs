module.exports=async function verifySupport({win,evaluate,waitFor,checks,capture,output}){
 const fs=require('node:fs'),path=require('node:path');
 const tab=async label=>{await evaluate(label=>[...document.querySelectorAll('.support-tabs [role=tab]')].find(button=>button.textContent===label).click(),label);};
 const fill=async(selector,text)=>{await evaluate(selector=>{const field=document.querySelector(selector);field.focus();field.select()},selector);await win.webContents.insertText(text)};
 await evaluate(()=>document.querySelector('[aria-label="Settings"]').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('.settings-nav')),'settings opens for support');
 await evaluate(()=>[...document.querySelectorAll('.settings-nav [role=tab]')].find(button=>button.textContent==='Help & support').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('.support-section')),'Help and support is accessible from Settings');
 await fill('.support-search input','scheduled');
 await waitFor(()=>evaluate(()=>document.querySelectorAll('.support-articles details').length===1),'help search filters actual offline guidance');
 await tab('Contact');
 if(!await evaluate(()=>document.querySelector('.support-contact').textContent.includes('Demo contact details')&&document.querySelector('.support-contact').textContent.includes('support@lymora.example')&&!document.querySelector('.support-contact a')))throw new Error('Demo contacts appear connected or actionable');
 checks.push('demo contacts are visibly labelled and have no misleading submission links');
 await tab('Feedback');
 await fill('.support-report input:not([type=checkbox])','A useful suggestion');await fill('.support-report textarea','Make the sidebar easier to navigate.');
 await tab('Help');await tab('Feedback');
 await waitFor(()=>evaluate(()=>document.querySelector('.support-report input:not([type=checkbox])').value==='A useful suggestion'),'feedback draft survives navigating away');
 if(await evaluate(()=>document.querySelector('.support-checkbox input').checked))throw new Error('Diagnostics opted in by default');
 await evaluate(()=>document.querySelector('.support-report button[type=submit]').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('.support-report-preview pre')),'feedback is prepared for explicit review');
 const plain=JSON.parse(await evaluate(()=>document.querySelector('.support-report-preview pre').textContent));if(plain.connection!==undefined||plain.kind!=='feedback')throw new Error('Feedback silently collected diagnostics');
 if(!await evaluate(()=>document.querySelector('.support-report-preview').textContent.includes('has not been submitted')))throw new Error('UI pretends feedback was submitted');
 const saved=path.join(output,'support-feedback.json'),done=new Promise((resolve,reject)=>win.webContents.session.once('will-download',(_event,item)=>{item.setSavePath(saved);item.once('done',(_event,state)=>state==='completed'?resolve():reject(new Error('Report download '+state)))}));
 await evaluate(()=>[...document.querySelectorAll('.support-report-preview button')].find(button=>button.textContent==='Save report').click());await Promise.race([done,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Report download timed out')),5000))]);
 if(JSON.parse(fs.readFileSync(saved,'utf8')).content.title!=='A useful suggestion')throw new Error('Exported report changed its reviewed content');
 checks.push('feedback exports the reviewed JSON locally without pretending to submit it');
 await evaluate(()=>[...document.querySelectorAll('.support-report-actions button')].find(button=>button.textContent==='Clear draft').click());
 await waitFor(()=>evaluate(()=>!document.querySelector('.support-report input:not([type=checkbox])').value&&!document.querySelector('.support-report-preview')),'Clear draft removes saved feedback text and its preview');
 await tab('Report a problem');await fill('.support-report input:not([type=checkbox])','A test problem');await fill('.support-report textarea','A feature did not respond.');
 await evaluate(()=>document.querySelector('.support-checkbox input').click());
 await evaluate(()=>document.querySelector('.support-report button[type=submit]').click());
 await waitFor(()=>evaluate(()=>!!document.querySelector('.support-report-preview pre')),'problem report collects a connection summary only after explicit opt-in');
 const report=JSON.parse(await evaluate(()=>document.querySelector('.support-report-preview pre').textContent));if(!report.connection||Object.keys(report.connection).some(key=>!['available','backendReachable','udpBound','tcpBound','bindFailed','appearOffline','wsConnected','onlinePeersCount','allPeersCount','pooledConnectionsCount','wsConnectedClients','uptimeSeconds'].includes(key)))throw new Error('Problem report leaked raw diagnostics');
 for(const mode of ['dark','light']){
  if(await evaluate(()=>document.documentElement.dataset.theme)!==mode){await evaluate(()=>document.querySelector('[aria-label="Close dialog"]').click());await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());await evaluate(()=>document.querySelector('[aria-label="Settings"]').click());await evaluate(()=>[...document.querySelectorAll('.settings-nav [role=tab]')].find(button=>button.textContent==='Help & support').click());await tab('Report a problem');}
  win.setSize(800,550);win.webContents.setZoomFactor(1.25);
  await waitFor(()=>evaluate(()=>{const box=document.querySelector('.settings-dialog').getBoundingClientRect(),panel=document.querySelector('.settings-panel');return box.left>=0&&box.right<=innerWidth+1&&box.bottom<=innerHeight+1&&panel.scrollWidth<=panel.clientWidth+1&&panel.clientHeight>100}),mode+' support form stays contained at small size and 125% zoom');
  fs.writeFileSync(path.join(output,'support-'+mode+'.png'),(await capture()).toPNG());win.webContents.setZoomFactor(1);win.setSize(1280,800);
 }
 await evaluate(()=>document.querySelector('[aria-label="Close dialog"]').click());
 if(await evaluate(()=>document.documentElement.dataset.theme)!=='dark')await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
 checks.push('problem-report export works without a contact address; no external support service is configured');
};
