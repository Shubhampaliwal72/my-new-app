module.exports = async function verifyAccentUI({ evaluate, waitFor, checks, capture, output }) {
  const fs = require('node:fs'), path = require('node:path');
  const defaults = await evaluate(() => ({first:document.querySelector('.accent-options button')?.getAttribute('aria-label'), selected:document.querySelector('.accent-options button')?.getAttribute('aria-pressed')}));
  if(defaults.first!=='Lymora orange (default)'||defaults.selected!=='true')throw new Error('Orange is not the first default accent');
  checks.push('Lymora orange is first and selected by default');
  for(const mode of ['dark','light']) {
    await evaluate(mode=>[...document.querySelectorAll('.ui-theme-option')].find(button=>button.textContent.toLowerCase().includes(mode)).click(),mode);
    for(const [id,label] of [['orange','Lymora orange (default)'],['indigo','Indigo'],['blue','Blue'],['teal','Teal'],['purple','Purple'],['rose','Rose']]) {
      await evaluate(label=>document.querySelector('.accent-options [aria-label="'+label+'"]')?.click(),label);
      await waitFor(()=>evaluate(id=>document.documentElement.dataset.accent===id&&localStorage.getItem('lan_accent')===id,id),mode+' '+id+' accent applies and saves locally');
    }
    await evaluate(()=>{const input=document.querySelector('[aria-label="Custom accent color"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'#00ff00');input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));});
    await waitFor(()=>evaluate(()=>document.documentElement.dataset.accent==='#00FF00'&&document.querySelector('.accent-custom').dataset.selected==='true'),mode+' native color input applies a custom accent');
    const colors=await evaluate(()=>{const style=getComputedStyle(document.documentElement);return {primary:style.getPropertyValue('--button-primary').trim(),text:style.getPropertyValue('--button-primary-text').trim(),message:style.getPropertyValue('--message-outgoing').trim()}});
    if(colors.primary.toUpperCase()==='#00FF00'||colors.message.toUpperCase()==='#00FF00'||!/^#(?:fff|ffffff)$/i.test(colors.text))throw new Error('Bright custom color did not adapt for readable text: '+JSON.stringify(colors));
    checks.push(mode+' bright custom accent is adapted for white text');
    await evaluate(()=>document.querySelector('.accent-options button').click());
    await waitFor(()=>evaluate(()=>document.documentElement.dataset.accent==='orange'&&!document.documentElement.style.getPropertyValue('--accent')&&!document.documentElement.style.getPropertyValue('--message-outgoing')),mode+' orange restores the original theme');
    fs.writeFileSync(path.join(output,'appearance-'+mode+'.png'),(await capture()).toPNG());
  }
  await evaluate(()=>document.querySelector('.accent-options [aria-label="Blue"]').click());
  await evaluate(()=>[...document.querySelectorAll('.ui-theme-option')].find(button=>button.textContent.includes('Dark')).click());
  await waitFor(()=>evaluate(()=>document.documentElement.dataset.accent==='blue'&&document.documentElement.dataset.theme==='dark'),'chosen accent survives a light/dark theme switch');
};
