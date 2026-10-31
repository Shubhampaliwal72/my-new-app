module.exports = async function verifySecurity({ evaluate, waitFor, checks, securityFixture, capture, output }) {
  const fs = require('node:fs'), path = require('node:path');
  securityFixture.review();
  await evaluate(() => document.querySelector('[aria-label="Review device pairing"]').click());
  await waitFor(() => evaluate(() => document.querySelector('.security-dialog')?.textContent.includes('Confirm match')), 'pairing dialog displays an incoming request');
  if (!await evaluate(() => [...document.querySelectorAll('.security-fingerprint')].some(element => element.textContent.replaceAll(' ', '').length === 64))) throw new Error('Full pairing fingerprint missing');
  if (!await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Confirm match').disabled)) throw new Error('Pairing approved without explicit consent');
  await evaluate(() => document.querySelectorAll('.security-request input[type=checkbox]')[0].click());
  if (!await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Confirm match').disabled)) throw new Error('History linking was silently approved');
  await evaluate(() => document.querySelectorAll('.security-request input[type=checkbox]')[1].click());
  await waitFor(() => evaluate(() => ![...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Confirm match').disabled), 'both explicit pairing confirmations enable approval');
  for (const theme of ['dark', 'light']) {
    await evaluate(value => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle('dark', value === 'dark'); }, theme);
    await new Promise(resolve => setTimeout(resolve, 180));
    const bounded = await evaluate(() => { const el = document.querySelector('.security-dialog'), rect = el.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1; });
    if (!bounded) throw new Error('Security dialog overflows in ' + theme);
    fs.writeFileSync(path.join(output, 'security-' + theme + '.png'), (await capture()).toPNG());
  }
  await evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.classList.add('dark'); [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Confirm match').click(); });
  await waitFor(() => evaluate(() => document.querySelector('.security-dialog')?.textContent.includes('Waiting for confirmation on the other PC.')), 'one-sided approval displays waiting rather than paired');
  await evaluate(() => [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Cancel pairing').click());
  await waitFor(() => evaluate(() => !document.querySelector('.security-request')), 'pairing can be cancelled without trusting a device');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  await evaluate(() => document.querySelector('[aria-label="Settings"]').click());
  await evaluate(() => [...document.querySelectorAll('[role=tab]')].find(button => button.textContent === 'Privacy').click());
  await evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === 'Paired devices').click());
  await waitFor(() => evaluate(() => document.querySelectorAll('[role=dialog]').length === 1 && !!document.querySelector('.security-dialog')), 'privacy settings reuse the security dialog without competing focus traps');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  checks.push('full fingerprint, two explicit pairing choices, pending remote confirmation, cancellation, light/dark bounds and shared settings entry');
};
