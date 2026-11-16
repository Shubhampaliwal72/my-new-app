module.exports=async function({evaluate,waitFor,checks,messages,broadcast,peers,profile,clearFixture}){
 const peer=peers[0].id;
 const open=async()=>{
  await evaluate(()=>document.querySelector('[aria-label="Clear conversation"]').click());
  await waitFor(()=>evaluate(()=>document.querySelector('input[name="clear-scope"][value="me"]')?.checked),'local-only default');
  await evaluate(()=>document.querySelector('input[name="clear-scope"][value="everyone"]').click());
  await waitFor(()=>evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].some(b=>b.textContent.trim()==='Clear prepared copies'&&!b.disabled)),'both scopes prepared before confirmation');
 };
 await open();
 const retained={id:'after-prepared-scope',from:peers[0].displayName,senderPeerId:peer,to:profile.id,body:'Arrived after scope preparation',timestamp:Date.now(),outgoing:false,type:'text',status:'DELIVERED'};
 clearFixture.mark(retained);messages.push(retained);broadcast('/topic/messages',retained);
 await waitFor(()=>evaluate(()=>document.querySelector('main')?.textContent.includes('Arrived after scope preparation')),'concurrent arrival visible');
 await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.trim()==='Clear prepared copies').click());
 await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Pending:')),'queue acceptance shown as Pending');
 await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Confirmed: the other device acknowledged')),'peer acknowledgement shown as Confirmed');
 if(!await evaluate(()=>document.querySelector('main')?.textContent.includes('Arrived after scope preparation')))throw new Error('Scoped UI clear removed a newer message');
 await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.trim()==='Done').click());
 await open();clearFixture.failNext=true;
 await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.trim()==='Clear prepared copies').click());
 await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Not Confirmed:')),'uncertain result does not claim peer deletion');
 await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.trim()==='Retry confirmation').click());
 await waitFor(()=>evaluate(()=>document.querySelector('[role="dialog"]')?.textContent.includes('Confirmed: the other device acknowledged')),'explicit retry confirms the same operation');
 await evaluate(()=>[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.trim()==='Done').click());
 checks.push('S03 fixed-scope renderer: local default, prepare before confirm, Pending/Confirmed/Not Confirmed, newer arrival survives, explicit same-operation retry');
};
