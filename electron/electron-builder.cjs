const fs = require('node:fs');
const path = require('node:path');
const app = require('../backend-go/app-config.json');
const metadata = require('./package.json');
const { releaseSigningConfig } = require('../scripts/release-policy.cjs');
const base = metadata.build;
const contextFile = process.env.LYMORA_BUILD_CONTEXT;
if (!contextFile) throw new Error('Use npm run build:desktop (or npm run release) from the repository root. Direct packaging bypasses build allocation.');
const { info, output } = JSON.parse(fs.readFileSync(contextFile, 'utf8'));
if (metadata.version !== info.version || !Number.isInteger(info.buildNumber) || info.buildNumber < 1) throw new Error('Invalid or inconsistent packaging build context.');
const artifactPrefix = info.channel === 'release' ? 'Lymora-LAN' : info.channel === 'testing' ? 'Lymora-LAN-TESTING' : '${productName}';
const filename = artifactPrefix + '-${version}-build.' + info.buildLabel + '-${arch}.${ext}';
module.exports = {
  ...base,
  afterPack: async context => {
    if (info.channel !== 'testing') return;
    const updateConfig = path.join(context.packager.getResourcesDir(context.appOutDir), 'app-update.yml');
    if (fs.existsSync(updateConfig)) fs.unlinkSync(updateConfig);
  },
  productName: app.name,
  directories: { ...base.directories, output: path.resolve(output) },
  buildNumber: String(info.buildNumber),
  buildVersion: info.windowsVersion,
  win: { ...base.win, ...releaseSigningConfig(info) },
  artifactName: filename,
  extraMetadata: { productName: app.name, lymoraBuild: info },
  nsis: { ...base.nsis, shortcutName: app.name, artifactName: filename.replace(artifactPrefix + '-', artifactPrefix + '-Setup-') },
  portable: { ...base.portable, artifactName: filename.replace(artifactPrefix + '-', artifactPrefix + '-Portable-') },
  extraResources: [...base.extraResources.map(resource => resource.to === 'backend' && info.platform && info.platform !== 'win' ? { ...resource, filter: ['messenger-backend', 'build-manifest.json'] } : resource), { from: '../backend-go/app-config.json', to: 'app-config.json' }],
};
