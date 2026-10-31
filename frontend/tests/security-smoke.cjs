module.exports = async function verifySecurity({ evaluate, waitFor, checks, securityFixture, capture, output }) {
  const fs = require('node:fs'), path = require('node:path');
  securityFixture.forget();
  await evaluate(() => document.querySelector('[aria-label="Device connection details"]').click());
  await waitFor(() => evaluate(() => !!document.querySelector('.security-dialog')), 'connection details open');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  await waitFor(() => evaluate(() => !!document.querySelector('.connection-notice') && !document.querySelector('[aria-label="Send message"]')), 'unknown device shows Connect in chat instead of a failing composer');
  if (securityFixture.contacts.some(contact => contact.conversation === securityFixture.sessions[0]?.address)) throw new Error('Discovery approved a contact');
  await evaluate(() => [...document.querySelectorAll('.connection-notice button')].find(button => button.textContent === 'Connect').click());
  await waitFor(() => evaluate(() => document.querySelector('.connection-notice')?.textContent.includes('Waiting for the other PC to accept.')), 'one Connect click waits for the recipient without a second local confirmation');
  if (securityFixture.contacts.length !== 1) throw new Error('Sending a connection request saved trust prematurely');
  await evaluate(() => [...document.querySelectorAll('.connection-notice button')].find(button => button.textContent === 'Cancel request').click());
  await waitFor(() => evaluate(() => [...document.querySelectorAll('.connection-notice button')].some(button => button.textContent === 'Connect')), 'outgoing connection request can be cancelled');
  securityFixture.review();
  await evaluate(() => document.querySelector('[aria-label="Device connection details"]').click());
  await waitFor(() => evaluate(() => document.querySelector('.security-dialog')?.textContent.includes('Accept connection')), 'incoming request offers one acceptance');
  if (!await evaluate(() => [...document.querySelectorAll('.security-fingerprint')].some(element => element.textContent.replaceAll(' ', '').length === 64))) throw new Error('Optional full fingerprint missing');
  if (!await evaluate(() => document.querySelector('.security-request details')?.open === false)) throw new Error('Technical verification is expanded by default');
  if (await evaluate(() => !!document.querySelector('.security-request input[type=checkbox]'))) throw new Error('Connection requires confusing verification checkboxes');
  for (const theme of ['dark', 'light']) {
    await evaluate(value => { document.documentElement.dataset.theme = value; document.documentElement.classList.toggle('dark', value === 'dark'); }, theme);
    await new Promise(resolve => setTimeout(resolve, 180));
    const bounded = await evaluate(() => { const el = document.querySelector('.security-dialog'), rect = el.getBoundingClientRect(); return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight && el.scrollWidth <= el.clientWidth + 1; });
    if (!bounded) throw new Error('Security dialog overflows in ' + theme);
    fs.writeFileSync(path.join(output, 'security-' + theme + '.png'), (await capture()).toPNG());
  }
  await evaluate(() => { document.documentElement.dataset.theme = 'dark'; document.documentElement.classList.add('dark'); [...document.querySelectorAll('.security-dialog button')].find(button => button.textContent === 'Accept connection').click(); });
  await waitFor(() => evaluate(() => ![...document.querySelectorAll('.security-dialog button')].some(button => button.textContent === 'Accept connection') && document.querySelector('.security-dialog')?.textContent.includes('Saved connection')), 'explicit acceptance saves the connection');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  await waitFor(() => evaluate(() => !!document.querySelector('[aria-label="Send message"]') && !document.querySelector('.connection-notice')), 'accepted conversation immediately restores the normal message and file composer');
  await evaluate(() => document.querySelector('[aria-label="Settings"]').click());
  await evaluate(() => [...document.querySelectorAll('[role=tab]')].find(button => button.textContent === 'Privacy').click());
  await evaluate(() => [...document.querySelectorAll('[role=dialog] button')].find(button => button.textContent === 'Device connections').click());
  await waitFor(() => evaluate(() => document.querySelectorAll('[role=dialog]').length === 1 && !!document.querySelector('.security-dialog')), 'privacy settings reuse the security dialog without competing focus traps');
  await evaluate(() => [...document.querySelectorAll('.security-dialog article')].find(article => article.textContent.includes('Renderer Peer 2')).querySelector('button').click());
  await evaluate(() => [...document.querySelectorAll('.security-dialog article')].find(article => article.textContent.includes('Renderer Peer 2')).querySelectorAll('button')[1].click());
  await waitFor(() => evaluate(() => ![...document.querySelectorAll('.security-dialog article')].some(article => article.textContent.includes('Renderer Peer 2'))), 'disconnect removes the saved device and stale connection-success notices');
  await evaluate(() => document.querySelector('.security-dialog [aria-label="Close dialog"]').click());
  await waitFor(() => evaluate(() => !!document.querySelector('.connection-notice') && !document.querySelector('[aria-label="Send message"]')), 'disconnect immediately restores Connect instead of allowing sends');
  await evaluate(() => [...document.querySelectorAll('.connection-notice button')].find(button => button.textContent === 'Connect').click());
  await waitFor(() => evaluate(() => document.querySelector('.connection-notice')?.textContent.includes('Waiting for the other PC to accept.')), 'reconnecting needs new acceptance');
  securityFixture.complete(); // Simulate the other PC explicitly accepting this new request.
  await evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(() => evaluate(() => !!document.querySelector('[aria-label="Send message"]')), 'new acceptance restores the saved connection');
  checks.push('one-click Connect, recipient acceptance, no automatic discovery trust, cancellation, optional full fingerprint, restored composer, light/dark bounds and shared settings entry');
};
