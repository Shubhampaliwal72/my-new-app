module.exports = async function verifySecurity({ win, evaluate, waitFor, checks, securityFixture, capture, output }) {
  const fs = require('node:fs'), path = require('node:path');
  securityFixture.forget();
  if (!await evaluate(() => !!document.querySelector('[aria-label="Send message"]') && !document.querySelector('.connection-notice,.security-banner,[aria-label="Device connection details"]'))) throw new Error('Chat still requires device approval');
  await evaluate(() => document.querySelector('textarea').focus());
  await win.webContents.insertText('Direct chat without device approval');
  await evaluate(() => document.querySelector('[aria-label="Send message"]').click());
  await waitFor(() => evaluate(() => [...document.querySelectorAll('.ui-message-bubble')].some(element => element.textContent.includes('Direct chat without device approval'))), 'first message sends without Connect or Accept');
  if (securityFixture.contacts.length !== 1) throw new Error('First messaging did not record the device key');
  await evaluate(() => document.querySelector('[aria-label="Settings"]').click());
  await evaluate(() => [...document.querySelectorAll('[role=tab]')].find(button => button.textContent === 'Privacy').click());
  await evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === 'Device privacy').click());
  await waitFor(() => evaluate(() => document.querySelectorAll('[role=dialog]').length === 1 && document.querySelector('.security-dialog')?.textContent.includes('Saved device key')), 'privacy shows automatic saved keys without competing dialogs');
  if (await evaluate(() => [...document.querySelectorAll('.security-dialog button')].some(button => /^(Connect|Accept connection|Confirm match)$/.test(button.textContent)))) throw new Error('Privacy still presents device approval');
  await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Block device').focus());
  win.webContents.sendInputEvent({type:'keyDown',keyCode:'Tab'});win.webContents.sendInputEvent({type:'keyUp',keyCode:'Tab'});
  await waitFor(() => evaluate(() => document.activeElement?.tagName === 'SUMMARY'), 'optional privacy details remain keyboard reachable inside the dialog focus trap');
  for (const theme of ['dark', 'light']) {
    await evaluate(value => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle('dark', value === 'dark'); }, theme);
    const bounded = await evaluate(() => { const el = document.querySelector('.security-dialog'), rect = el.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1; });
    if (!bounded) throw new Error('Device privacy overflows in ' + theme);
    fs.writeFileSync(path.join(output, 'security-' + theme + '.png'), (await capture()).toPNG());
  }
  await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Block device').click());
  await waitFor(() => evaluate(() => document.querySelector('.security-dialog')?.textContent.includes('Unblock device')), 'blocking remains available');
  await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Unblock device').click());
  await waitFor(() => evaluate(() => !document.querySelector('.security-dialog')?.textContent.includes('Unblock device')), 'unblocking does not require new approval');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  await waitFor(() => evaluate(() => !!document.querySelector('[aria-label="Send message"]')), 'ordinary composer remains available after privacy settings');
  await evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.classList.add('dark'); });
  checks.push('direct first-message flow, automatic saved keys, no approval prompts or chat shield, block/unblock, light/dark privacy and shared Settings entry');
};
