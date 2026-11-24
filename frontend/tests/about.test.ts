import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import AboutSection from '../src/features/settings/AboutSection';
import { readBuildInfo } from '../../electron/src/buildInfo';

test('browser About uses real package version without fabricating a numbered build', () => {
  const html = renderToStaticMarkup(createElement(AboutSection));
  const metadata = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(html.includes(metadata.version));
  assert.ok(html.includes('Unnumbered'));
  assert.ok(html.includes('Unpackaged development'));
});

test('Electron reads version/build from packaged metadata and rejects inconsistent values', t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'lymora-about-'));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'package.json');
  const lymoraBuild = { version: '1.2.3', buildNumber: 7, buildLabel: '007', channel: 'development', builtAt: '2026-10-27T00:00:00.000Z', commit: 'abc123' };
  fs.writeFileSync(file, JSON.stringify({ version: '1.2.3', lymoraBuild }));
  assert.deepEqual(readBuildInfo(directory, '1.2.3', true), lymoraBuild);
  lymoraBuild.channel = 'testing';
  fs.writeFileSync(file, JSON.stringify({ version: '1.2.3', lymoraBuild }));
  assert.equal(readBuildInfo(directory, '1.2.3', true).channel, 'testing');
  lymoraBuild.channel = 'development';
  assert.throws(() => readBuildInfo(directory, '1.2.4', true), /inconsistent/);
  assert.equal(readBuildInfo(directory, '1.2.3', false).buildNumber, null);
  lymoraBuild.buildLabel = '008';
  fs.writeFileSync(file, JSON.stringify({ lymoraBuild }));
  assert.throws(() => readBuildInfo(directory, '1.2.3', true), /inconsistent/);
});
