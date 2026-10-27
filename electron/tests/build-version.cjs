// Exercise a real archived package and its preload without starting messaging or changing consent.
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs');
const rawFs = require('original-fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const { archivedBuilds } = require('../../scripts/build-state.cjs');
const root = path.resolve(__dirname, '../..');
const builds = archivedBuilds(root).filter(info => (info.platform || 'win') === 'win').sort((a, b) => b.buildNumber - a.buildNumber);
if (!builds.length) throw new Error('Build a numbered Windows package first.');
const latest = builds[0];
const directory = path.join(root, 'electron/dist-installer', latest.channel, latest.version, `build-${latest.buildLabel}`);
const archive = path.join(directory, 'win-unpacked/resources/app.asar');
const userData = path.join(root, '.build/verification/user-data');
fs.mkdirSync(userData, { recursive: true });
app.setPath('userData', userData);

app.whenReady().then(async () => {
  for (const artifact of latest.artifacts) {
    const hash = crypto.createHash('sha256').update(rawFs.readFileSync(path.join(directory, artifact.name))).digest('hex');
    assert.equal(hash, artifact.sha256, `Artifact hash differs: ${artifact.name}`);
  }
  const packaged = JSON.parse(fs.readFileSync(path.join(archive, 'package.json'), 'utf8'));
  const { readBuildInfo } = require(path.join(archive, 'dist/buildInfo.js'));
  const info = readBuildInfo(archive, packaged.version, true);
  assert.equal(info.version, latest.version);
  assert.equal(info.buildLabel, latest.buildLabel);
  assert.equal(info.buildNumber, latest.buildNumber);
  assert.equal(require(path.join(archive, 'node_modules/ws/package.json')).name, 'ws');
  ipcMain.handle('get-app-build-info', () => readBuildInfo(archive, packaged.version, true));
  const win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(archive, 'dist/preload.js'), contextIsolation: true, nodeIntegration: false } });
  await win.loadURL('data:text/html,<title>Build metadata verification</title>');
  const bridged = await win.webContents.executeJavaScript('window.electronAPI.getAppBuildInfo()');
  assert.deepEqual(bridged, info, 'Real packaged preload must return the packaged About metadata.');
  win.destroy();
  console.log(JSON.stringify({ passed: true, directory, verifiedArtifactCount: latest.artifacts.length, about: info, packagedPreload: true, wsRuntime: true }, null, 2));
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
