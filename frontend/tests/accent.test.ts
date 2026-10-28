import assert from 'node:assert/strict';
import test from 'node:test';
import { ACCENT_PRESETS, ACCENT_TOKENS, accentSeed, accentVariables, colorContrast, normalizeAccent, type AccentChoice } from '../src/features/settings/accent';

test('orange remains first and falls back to the original theme without token overrides', () => {
  assert.equal(ACCENT_PRESETS[0].id, 'orange');
  for (const value of [null, undefined, '', 'invalid', '#abc', 'url(https://invalid)', {}, '#ffffff; color:red']) assert.equal(normalizeAccent(value), 'orange');
  assert.equal(normalizeAccent('#abc123'), '#ABC123');
  assert.equal(normalizeAccent('blue'), 'blue');
  assert.equal(accentSeed('orange'), '#F06423');
  assert.deepEqual(accentVariables('orange', 'light'), {});
  assert.deepEqual(accentVariables('orange', 'dark'), {});
});

for (const mode of ['light', 'dark'] as const) test(mode + ' presets and extreme custom colors keep text and actions readable', () => {
  const choices: AccentChoice[] = [...ACCENT_PRESETS.slice(1).map(preset => preset.id), '#FFFFFF', '#000000', '#FFFF00', '#00FF00', '#00FFFF', '#FF00FF', '#808080', '#ABC123'];
  for (const choice of choices) {
    const colors = accentVariables(choice, mode);
    assert.ok(colorContrast(colors['--button-primary']!, '#FFFFFF') >= 4.5, choice + ' primary text');
    assert.ok(colorContrast(colors['--composer-send-bg']!, '#FFFFFF') >= 4.5, choice + ' send icon');
    assert.ok(colorContrast(colors['--message-outgoing']!, '#FFFFFF') >= 6, choice + ' message text');
    for (const receipt of ['#FFF0C2', '#F9EDE8']) assert.ok(colorContrast(colors['--message-outgoing']!, receipt) >= 4.5, choice + ' delivery ticks');
    for (const surface of [colors['--accent-subtle']!, mode === 'dark' ? '#272A30' : '#FFFFFF']) assert.ok(colorContrast(colors['--accent-text']!, surface) >= 4.5, choice + ' selected text');
    for (const [name, value] of Object.entries(colors)) {
      assert.ok(ACCENT_TOKENS.includes(name as typeof ACCENT_TOKENS[number]));
      assert.match(value, /^#[0-9A-F]{6}([0-9A-F]{2})?$/);
    }
    assert.ok(!('--canvas' in colors)); assert.ok(!('--success' in colors)); assert.ok(!('--error' in colors));
  }
});
