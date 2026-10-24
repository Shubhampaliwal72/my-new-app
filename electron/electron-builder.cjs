const app = require('../backend-go/app-config.json');
const base = require('./package.json').build;
module.exports = {...base,productName:app.name,extraMetadata:{productName:app.name},nsis:{...base.nsis,shortcutName:app.name,artifactName:'${productName}-Setup-${version}.${ext}'},extraResources:[...base.extraResources,{from:'../backend-go/app-config.json',to:'app-config.json'}]};
