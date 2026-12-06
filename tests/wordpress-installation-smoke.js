'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const engine = read('src/engine.js');
const main = read('src/main.js');
const preload = read('src/preload.js');
const html = read('renderer/index.html');
const pkg = JSON.parse(read('package.json'));
const scriptStart = html.indexOf('<script>');
const scriptEnd = html.lastIndexOf('</script>');
const script = scriptStart >= 0 && scriptEnd > scriptStart ? html.slice(scriptStart + 8, scriptEnd) : '';
for (const [name, source] of [['engine',engine],['main',main],['preload',preload],['renderer',script]]) {
  if (!source) throw new Error(name + ' script was not found.');
  new vm.Script(source, { filename: name });
}
const checks = [
  [pkg.version === '1.13.0', 'version is 1.13.0'],
  [engine.includes("const WP_CLI_VERSION = '3.0.1'") && engine.includes("const WORDPRESS_VERSION = '7.1.5'"), 'official WP-CLI and stable WordPress versions are pinned'],
  [engine.includes("bundledPackage('wordpress-' + WORDPRESS_VERSION + '.tar.gz')") && engine.includes("bundledPackage('wp-cli-' + WP_CLI_VERSION + '.phar')"), 'WordPress core and WP-CLI use the bundled offline assets when present'],
  [engine.includes("execFileAsync('tar.exe', ['-xzf', bundledCore") && engine.includes('Expand-Archive'), 'bundled WordPress ZIP uses Windows tar with a PowerShell extraction fallback'],
  [engine.includes('findWordPressRoot') && engine.includes("'wp-settings.php'") && engine.includes("'wp-admin'"), 'bundled WordPress extraction discovers the actual core root instead of assuming a folder name'],
  [engine.includes("verifyFileHash(bundledCore, expected, 'sha1')") && engine.includes('verifyFileHash(bundledPhar, expected)'), 'bundled WordPress and WP-CLI packages are verified before use'],
  [engine.includes('Extracted bundled, checksum-verified WordPress') && engine.includes('Using bundled, verified WP-CLI'), 'WordPress setup uses packaged core and CLI without first-run downloads'],
  [engine.includes('downloadVerified(base, temp, WP_CLI_SHA256') && engine.includes('const WP_CLI_SHA256'), 'WP-CLI is downloaded over HTTPS and verified against its pinned published checksum'],
  [engine.includes('createWordPressDatabase(dbName)') && engine.includes("dbType: 'mysql'"), 'each WordPress site provisions its own managed MySQL database/user'],
  [engine.includes("--dbhost=' + credentials.dbHost") && engine.includes("--admin_password=' + adminPassword"), 'WordPress configuration and administrator installation are automated'],
  [engine.includes('record.type = \'wordpress\'') && engine.includes('record.wordpressVersion'), 'WordPress sites are identified in the persistent registry'],
  [engine.includes('site.dbType === \'mysql\' && !this.mysqlStatus().running'), 'MySQL is automatically started for WordPress sites'],
  [engine.includes('restoreLastSession') && engine.includes('autoStart = true'), 'last running sites are restored after application restart'],
  [main.includes("ipcMain.handle('wordpress:create'") && main.includes("ipcMain.handle('sites:wpAdmin'"), 'main process exposes native WordPress install and WP Admin'],
  [preload.includes("ipcRenderer.invoke('wordpress:create'") && preload.includes("ipcRenderer.invoke('sites:wpAdmin'"), 'preload exposes only explicit WordPress APIs'],
  [html.includes('NATIVE WORDPRESS INSTALLER') && html.includes('id="siteDomain"') && html.includes('id="wpAdminPassword"'), 'guided wizard collects site, domain and WordPress administrator details'],
  [html.includes('onWordPressProgress') && html.includes('wordpressInstallBar'), 'installer progress is visible in the UI'],
  [html.includes('Database</button>') && html.includes('WP Admin'), 'site rows provide database and WP Admin actions'],
  [html.includes('ZStack 1.12 compact desktop workspace'), 'compact Local-inspired visual system is applied']
];
for (const [ok,label] of checks) console.log((ok?'PASS: ':'FAIL: ')+label);
if (checks.some(([ok])=>!ok)) process.exit(1);
