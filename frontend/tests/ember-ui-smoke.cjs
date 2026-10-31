// Geometry and zoom regression checks against the live source renderer.
module.exports = async function verifyEmber({ win, evaluate, waitFor, checks, output, capture }) {
  const fs = require('node:fs'), path = require('node:path');
  const fonts=await evaluate(()=>[document.querySelector('.ui-app'),document.querySelector('.composer-textarea')].map(element=>getComputedStyle(element).fontFamily));
  if(fonts.some(font=>!font.includes('Segoe UI')))throw new Error('UI font is inconsistent: '+JSON.stringify(fonts));
  checks.push('local Segoe UI font is shared by the application and composer');
  if(process.platform==='win32') {
    const title=await evaluate(()=>({drag:getComputedStyle(document.querySelector('.ui-app-header')).getPropertyValue('-webkit-app-region'),buttons:getComputedStyle(document.querySelector('.ui-actions')).getPropertyValue('-webkit-app-region'),native:!!navigator.windowControlsOverlay?.visible}));
    if(title.drag!=='drag'||title.buttons!=='no-drag'||!title.native)throw new Error('Integrated native caption overlay is missing: '+JSON.stringify(title));
    checks.push('Windows caption overlay is visible with a draggable header and clickable application controls');
  }
  try {
    for (const mode of ['dark', 'light']) {
      if (await evaluate(() => document.documentElement.dataset.theme) !== mode) await evaluate(() => document.querySelector('.ui-app-header .ui-icon-button').click());
      for (const [width, height, zoom] of [[1280,800,1], [960,640,1], [800,550,1], [1280,800,1.25], [1280,800,1.5]]) {
        win.setSize(width,height); win.webContents.setZoomFactor(zoom);
        await waitFor(() => evaluate(() => {
          const header=document.querySelector('.ui-app-header'), rail=document.querySelector('.ui-rail'), composer=document.querySelector('.message-composer-bar'), sidebar=document.querySelector('.ui-sidebar'), list=document.querySelector('.message-list');
          if(!header||!rail||!composer||!list)return false;
          const box=composer.getBoundingClientRect(), heading=header.getBoundingClientRect(), input=document.querySelector('.composer-textarea').getBoundingClientRect();
          const name=document.querySelector('.ui-brand-name').getBoundingClientRect(),tagline=document.querySelector('.ui-brand-tagline').getBoundingClientRect(),overlay=navigator.windowControlsOverlay;
          // Chromium quantizes the 2px border at fractional Windows display scales.
          const borderVisible=parseFloat(getComputedStyle(header).borderBottomWidth)>=1.5&&(!overlay?.visible||overlay.getTitlebarAreaRect().bottom<=heading.bottom-1);
          return borderVisible&&tagline.height>0&&tagline.top>=name.bottom&&Math.abs(tagline.left-name.left)<1&&Math.abs(heading.height-54)<.5 && Math.abs(rail.getBoundingClientRect().width-60)<.5 && sidebar.getBoundingClientRect().width<=344.5 && box.left>=0 && box.right<=innerWidth+1 && box.bottom<=innerHeight+1 && input.width>24 && document.querySelector('.ui-actions').getBoundingClientRect().right<=heading.right-100 && document.documentElement.scrollWidth<=innerWidth && list.clientHeight>40;
        }), mode+' layout stays contained at '+width+'x'+height+' with '+Math.round(zoom*100)+'% zoom');
        await new Promise(resolve=>setTimeout(resolve,200));
        if(width===1280&&zoom===1)fs.writeFileSync(path.join(output,'ember-'+mode+'.png'),(await capture()).toPNG());
      }
    }
    checks.push('Ember header, rail, composer and independent message scrolling remain usable across window sizes and renderer zoom');
    checks.push('stacked brand tagline stays visible and the full-width separator remains below the native caption overlay across both themes and zoom levels');
  } finally { win.webContents.setZoomFactor(1); win.setSize(1280,800); }
};
