module.exports=async function verifyComposerLayout({win,evaluate,waitFor,checks}){
 const originalTheme=await evaluate(()=>document.documentElement.dataset.theme);
 for(const theme of ['dark','light']){
  if(await evaluate(()=>document.documentElement.dataset.theme)!==theme)await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
  const geometry=await evaluate(()=>{
   const bar=document.querySelector('.message-composer-bar').getBoundingClientRect(),shell=document.querySelector('.composer-input-shell').getBoundingClientRect(),field=document.querySelector('.composer-textarea').getBoundingClientRect(),hint=document.querySelector('.composer-inline-hint').getBoundingClientRect();
   const controls=[...document.querySelectorAll('.composer-tool,.composer-send')].map(button=>button.getBoundingClientRect());
   return {height:bar.height,fieldHeight:field.height,round:parseFloat(getComputedStyle(document.querySelector('.composer-input-shell')).borderRadius)>=shell.height/2,centered:[field,hint,...controls].every(box=>Math.abs(box.top+box.height/2-(bar.top+bar.height/2))<1),separate:field.right<=hint.left&&hint.right<shell.right};
  });
  if(geometry.height>62||geometry.fieldHeight>41||!geometry.round||!geometry.centered||!geometry.separate)throw new Error('Composer is too tall or misaligned: '+JSON.stringify(geometry));
  await evaluate(()=>document.querySelector('.composer-textarea').focus());
  await win.webContents.insertText('First line\nSecond line\nThird line');
  await waitFor(()=>evaluate(()=>{const field=document.querySelector('.composer-textarea');return field.value.includes('Third line')&&field.clientHeight>60&&field.clientHeight<=128}),theme+' shared composer grows for multiline text');
  await evaluate(()=>document.querySelector('.composer-textarea').select());await win.webContents.insertText('');
  await waitFor(()=>evaluate(()=>document.querySelector('.composer-textarea').value===''&&document.querySelector('.message-composer-bar').getBoundingClientRect().height<=62),theme+' empty composer returns to one compact row');
 }
 if(await evaluate(()=>document.documentElement.dataset.theme)!==originalTheme)await evaluate(()=>document.querySelector('.ui-app-header .ui-icon-button').click());
 checks.push('rounded composer keeps attachment emoji placeholder hint and send button horizontally centered without overlapping the typing area in both themes');
};
