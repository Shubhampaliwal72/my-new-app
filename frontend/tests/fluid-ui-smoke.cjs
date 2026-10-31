// Additional real-renderer checks; uses the existing isolated Electron fixture.
module.exports = async function verifyFluidUI({ win, evaluate, waitFor, messages, checks, output, capture }) {
  const fs = require('node:fs'), path = require('node:path');
  // CDP dispatch reaches the hidden offscreen window without stealing OS focus.
  win.webContents.debugger.attach('1.3');
  const key = async modifiers => {
    const input = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, modifiers: (modifiers.includes('shift') ? 8 : 0) | (modifiers.includes('control') ? 2 : 0) };
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyDown', ...input, text: '\r', unmodifiedText: '\r' });
    await win.webContents.debugger.sendCommand('Input.dispatchKeyEvent', { type: 'keyUp', ...input });
    await new Promise(resolve => setTimeout(resolve, 80));
  };
  await evaluate(() => document.querySelector('textarea').focus());
  await win.webContents.insertText('First line');
  await waitFor(() => evaluate(() => document.querySelector('textarea').value === 'First line'), 'multiline draft receives native text');
  const before = messages.length;
  await key(['shift']);
  await win.webContents.insertText('Second line');
  const shiftValue = await evaluate(() => document.querySelector('textarea').value);
  if (shiftValue !== 'First line\nSecond line') throw new Error('Shift+Enter result: ' + JSON.stringify(shiftValue));
  checks.push('Shift+Enter inserts a real newline');
  if (messages.length !== before) throw new Error('Shift+Enter sent the draft');
  await key(['control', 'shift']);
  await waitFor(() => evaluate(() => document.querySelector('textarea').value.endsWith('\n')), 'Ctrl+Shift+Enter inserts a newline');
  await win.webContents.insertText('Third line');
  await key(['control']);
  await waitFor(() => messages.length === before + 1, 'Ctrl+Enter sends the multiline draft once');
  if (messages.at(-1).body !== 'First line\nSecond line\nThird line') throw new Error('Multiline message body changed');
  await waitFor(() => evaluate(() => document.querySelector('textarea').value === ''), 'shortcut send clears the composer');
  await win.webContents.insertText('Enter shortcut');
  await key([]);
  await waitFor(() => messages.length === before + 2, 'Enter sends once');
  await evaluate(() => document.querySelector('textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })));
  if (messages.length !== before + 2) throw new Error('IME composition Enter sent a message');
  checks.push('IME composition Enter never submits');

  await evaluate(() => document.querySelector('textarea').focus());
  const pointer = await evaluate(() => { const box = document.querySelector('[aria-label="Network"]').getBoundingClientRect(); return { x: Math.round(box.left + box.width / 2), y: Math.round(box.top + box.height / 2) }; });
  await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', ...pointer });
  await waitFor(() => evaluate(() => !!document.querySelector('[role="tooltip"]')), 'pointer hover opens the shared tooltip');
  await win.webContents.debugger.sendCommand('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 600, y: 300 });
  await waitFor(() => evaluate(() => !document.querySelector('[role="tooltip"]')), 'pointer leave clears the tooltip');

  for (const mode of ['dark', 'light']) {
    if (await evaluate(() => document.documentElement.dataset.theme) !== mode) {
      await evaluate(() => document.querySelector('.ui-app-header .ui-icon-button').click());
    }
    await waitFor(() => evaluate(expected => document.documentElement.dataset.theme === expected, mode), mode + ' theme selected');
    await evaluate(() => { document.querySelector('textarea').focus(); document.querySelector('[aria-label="Network"]').focus(); });
    await waitFor(() => evaluate(() => document.querySelector('[role="tooltip"]')?.textContent === 'Network and connection help'), mode + ' keyboard tooltip opens');
    await new Promise(resolve => setTimeout(resolve, 300));
    const hint = await evaluate(() => {
      const popup = document.querySelector('[role="tooltip"]'), box = popup.getBoundingClientRect(), style = getComputedStyle(popup);
      return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: innerWidth, height: innerHeight,
        radius: style.borderTopLeftRadius, background: style.backgroundColor, color: style.color,
        border:style.borderTopColor,accent:getComputedStyle(document.querySelector('.ui-count')).backgroundColor,
        described: document.activeElement.getAttribute('aria-describedby') === popup.id,
        side: popup.dataset.side, anchorRight: document.activeElement.getBoundingClientRect().right };
    });
    if (!hint.described || hint.left < 0 || hint.right > hint.width || hint.top < 0 || hint.bottom > hint.height || hint.radius !== '999px' || hint.color === hint.background) throw new Error('Invalid tooltip placement/style: ' + JSON.stringify(hint));
    if(hint.background===hint.accent||hint.background===hint.border)throw new Error('Tooltip blends into accent controls or has no distinct edge');
    if (hint.side !== 'right' || hint.left < hint.anchorRight) throw new Error('Rail tooltip did not prefer the right side');
    fs.writeFileSync(path.join(output, 'fluid-' + mode + '.png'), (await capture()).toPNG());
    await evaluate(() => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })));
    await waitFor(() => evaluate(() => !document.querySelector('[role="tooltip"]')), mode + ' tooltip dismisses with Escape');
  }
  await evaluate(() => document.querySelector('.ui-app-header .ui-icon-button').click()); // Restore dark.
  const presence = await evaluate(() => ({
    avatarDots: document.querySelectorAll('.ui-avatar .ui-status-dot').length,
    headerDots: document.querySelectorAll('.conversation-header .ui-status-dot').length,
    text: document.querySelector('.conversation-header .ui-presence')?.textContent,
  }));
  if (presence.avatarDots!==2 || presence.headerDots!==1 || presence.text !== 'Online') throw new Error('Redundant or missing presence: ' + JSON.stringify(presence));
  checks.push('peer avatars and header use one round presence dot each');

  await evaluate(() => document.querySelector('[aria-label="Renderer Peer 3"]').click());
  await evaluate(() => document.querySelector('[aria-label="Renderer Peer 2"]').click());
  await waitFor(() => evaluate(() => !document.querySelector('.ui-message[data-arrival="true"]')), 'opening existing history does not replay message entrances');

  try {
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await evaluate(() => { document.querySelector('[aria-label="Settings"]').focus(); document.querySelector('[aria-label="Settings"]').click(); });
    await waitFor(() => evaluate(() => !!document.querySelector('.ui-dialog')), 'reduced-motion settings opens');
    const motion = await evaluate(() => ({
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animation: getComputedStyle(document.querySelector('.ui-dialog')).animationName,
      transition: getComputedStyle(document.querySelector('.composer-send')).transitionDuration,
    }));
    if (!motion.reduced || motion.animation !== 'none' || motion.transition !== '0s') throw new Error('Reduced motion ignored: ' + JSON.stringify(motion));
    checks.push('reduced-motion disables dialog animation and control transitions');
    await evaluate(() => document.querySelector('[aria-label="Close dialog"]').click());
  } finally {
    await win.webContents.debugger.sendCommand('Emulation.setEmulatedMedia', { features: [] });
    win.webContents.debugger.detach();
  }
  await evaluate(() => document.querySelector('textarea').focus());
};
