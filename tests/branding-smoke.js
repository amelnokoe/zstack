'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('renderer/index.html');
const pkg = JSON.parse(read('package.json'));
const main = read('src/main.js');
const checks = [
  [pkg.version === '1.12.1', 'package version is 1.12.1'],
  [pkg.author === 'Zynkara Technologies Limited', 'publisher metadata is present'],
  [pkg.description.includes('compact Windows-first local development workspace'), 'product description is present'],
  [html.includes('Your Development Workspace'), 'product tagline is present'],
  [html.includes('id="wordPressStudio"'), 'WordPress Studio remains integrated as an optional tool'],
  [html.includes('id="workspaceModules"'), 'Add-ons workspace is present'],
  [html.includes('function navTo(id,button)') && html.includes('buildWorkspacePages()'), 'navigation uses isolated page views'],
  [html.includes('data-view="overview"') && html.includes('data-view="projects"') && html.includes('data-view="runtime"'), 'primary workspace tabs are registered'],
  [html.includes("addons:{title:'Add-ons'") && html.includes("items:['workspaceModules','wordPressStudio']"), 'planned extensions are grouped under Add-ons'],
  [html.includes('id="importModal"') && html.includes('function confirmImportSite()'), 'project import has a visible in-app dialog'],
  [html.includes('Choose archive &amp; import') && main.includes("title: 'Select a ZStack project archive'"), 'project import opens a filtered archive picker'],
  [html.includes('WINDOWS · V1.12.1'), 'workspace version label is updated'],
  [html.includes('Database Manager') && html.includes('Mail Catcher') && html.includes('Blueprint Library'), 'planned developer tools are clearly labelled'],
  [html.includes('../assets/zstack-mark.svg'), 'desktop UI uses the shared SVG logo asset'],
  [fs.existsSync(path.join(root, 'assets', 'zstack-mark.svg')), 'source SVG logo is present'],
  [fs.existsSync(path.join(root, 'scripts', 'build-icon.js')), 'Windows icon build script is present'],
  [!html.includes('Local Development, Without XAMPP'), 'retired tagline is removed'],
  [html.includes('id="aboutPanel"'), 'About ZStack panel is present'],
  [html.includes('setupEssentials()') && html.includes('Set up ZStack automatically'), 'guided one-click setup is wired into the UI'],
  [html.includes('LOCAL MODE · NO ACCOUNT REQUIRED'), 'local-first mode is visible'],
  [html.includes('id="aboutVersion"'), 'About panel exposes version label'],
  [main.includes("title: 'ZStack — Your Development Workspace'"), 'desktop window title is updated'],
  [read('src/engine.js').includes('installEssentialRuntimes'), 'engine provides guided essentials installation'],
  [read('src/engine.js').includes('Get-AuthenticodeSignature'), 'Microsoft prerequisite installer signature is verified'],
  [read('src/preload.js').includes("'runtime:install-essentials'"), 'guided setup is exposed through the isolated preload API'],
  [main.includes("'runtime:install-essentials'"), 'guided setup IPC handler is registered']
];
const failed = checks.filter(([ok]) => !ok);
for (const [ok, label] of checks) console.log((ok ? 'PASS: ' : 'FAIL: ') + label);
if (failed.length) process.exit(1);
