'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('renderer/index.html');
const pkg = JSON.parse(read('package.json'));
const main = read('src/main.js');
const checks = [
  [pkg.version === '1.7.0', 'package version is 1.7.0'],
  [pkg.author === 'Zynkara Technologies Limited', 'publisher metadata is present'],
  [pkg.description.includes('Your Development Workspace'), 'new product description is present'],
  [html.includes('Your Development Workspace'), 'new product tagline is present'],
  [html.includes('../assets/zstack-mark.svg'), 'desktop UI uses the shared SVG logo asset'],
  [fs.existsSync(path.join(root, 'assets', 'zstack-mark.svg')), 'source SVG logo is present'],
  [fs.existsSync(path.join(root, 'scripts', 'build-icon.js')), 'Windows icon build script is present'],
  [!html.includes('Local Development, Without XAMPP'), 'retired tagline is removed'],
  [html.includes('id="aboutPanel"'), 'About ZStack panel is present'],
  [html.includes('LOCAL MODE · NO ACCOUNT REQUIRED'), 'local-first mode is visible'],
  [html.includes('id="aboutVersion"'), 'About panel exposes version label'],
  [main.includes("title: 'ZStack — Your Development Workspace'"), 'desktop window title is updated']
];
const failed = checks.filter(([ok]) => !ok);
for (const [ok, label] of checks) console.log((ok ? 'PASS: ' : 'FAIL: ') + label);
if (failed.length) process.exit(1);
