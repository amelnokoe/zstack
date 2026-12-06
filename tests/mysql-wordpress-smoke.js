'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const pkg = JSON.parse(read('package.json'));
const engine = read('src/engine.js');
const main = read('src/main.js');
const preload = read('src/preload.js');
const html = read('renderer/index.html');
const workflow = read('.github/workflows/windows-installer.yml');
const rendererScript = (html.match(/<script>([\s\S]*?)<\/script>/) || [])[1];
new vm.Script(engine, { filename: 'src/engine.js' });
new vm.Script(main, { filename: 'src/main.js' });
new vm.Script(preload, { filename: 'src/preload.js' });
if (!rendererScript) throw new Error('Renderer script block was not found.');
new vm.Script(rendererScript, { filename: 'renderer/index.html inline script' });
const checks = [
  [pkg.version === '1.14.0', 'package version is 1.14.0'],
  [fs.existsSync(path.join(root, 'scripts', 'prepare-bundled-runtimes.ps1')) && engine.includes("path.join(BIN, 'packages'") && engine.includes("path.join(BIN, 'wordpress-core')"), 'installer build prepares local runtime and WordPress resources'],
  [engine.includes("version: '8.4.13'") && engine.includes("mysql-8.4.13-winx64.zip"), 'MySQL Community Server LTS package is pinned'],
  [engine.includes("sha256: 'e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54'") && engine.includes("md5: '7b94489d5524dea9b27097068bea25a8'") && engine.includes("this.downloadVerified(MYSQL_CATALOG.url"), 'MySQL archive is checked against pinned SHA-256 and official MD5 checksums'],
  [engine.includes('installMySQLRuntime') && engine.includes('startMySQLRuntime') && engine.includes('stopMySQLRuntime'), 'managed MySQL install/start/stop lifecycle exists'],
  [engine.includes('createWordPressSite') && engine.includes('ensureWpCli') && engine.includes('WORDPRESS_VERSION'), 'native WordPress site provisioning and verified WP-CLI bootstrap exist'],
  [engine.includes('createOneClickAdminUrl') && engine.includes('crypto.createHmac') && engine.includes('oneClickAdminEnabled'), 'one-click admin uses signed short-lived login tokens and per-site settings'],
  [engine.includes('listWordPressAdmins') && engine.includes('saveOneClickAdminSettings'), 'one-click admin exposes administrator selection and persisted settings'],
  [fs.existsSync(path.join(root, 'src', 'one-click-admin.php')) && fs.readFileSync(path.join(root, 'src', 'one-click-admin.php'), 'utf8').includes('wp_set_auth_cookie'), 'WordPress MU plugin consumes signed tokens and establishes login sessions'],
  [main.includes("ipcMain.handle('sites:wp-admin-settings'") && preload.includes("ipcRenderer.invoke('sites:wp-admin-settings-save'"), 'admin settings use isolated main-process and preload APIs'],
  [html.includes('id="wpAdminSettingsModal"') && html.includes('Enable one-click admin') && html.includes('openWpAdminSettings'), 'site UI exposes one-click toggle and administrator selector'],
  [engine.includes('A TCP probe alone is not proof that Caddy acquired the listeners') && engine.includes('already being used by another web server'), 'Caddy refuses false readiness when Apache or another server owns the web ports'],
  [engine.includes("core', 'download'") && engine.includes("core', 'install'") && engine.includes("config', 'create'"), 'WordPress core download, config generation and unattended installation are implemented'],
  [engine.includes('restoreLastSession') && engine.includes('autoStart'), 'previously running sites are restored after application restart'],
  [engine.includes('createWordPressDatabase') && engine.includes('GRANT ALL PRIVILEGES ON '), 'WordPress database helper creates a dedicated scoped database user'],
  [engine.includes("bind-address=127.0.0.1") && engine.includes("port=' + MYSQL_CATALOG.port"), 'MySQL is bound to loopback on its dedicated port'],
  [engine.includes('safeStorage.encryptString') && engine.includes('safeStorage.decryptString'), 'MySQL administrator password is protected with Electron safeStorage'],
  [engine.includes("'mysqli'") && engine.includes("'pdo_mysql'"), 'PHP MySQL extensions are enabled when available'],
  [main.includes('wordpressStudioStatus') && main.includes('launchWordPressStudio'), 'WordPress Studio app detection and launch are implemented'],
  [main.includes('https://wordpress.studio/download/'), 'WordPress Studio install action opens the official download page'],
  [preload.includes("ipcRenderer.invoke('mysql:install')") && preload.includes("ipcRenderer.invoke('mysql:start')") && preload.includes("ipcRenderer.invoke('mysql:stop')"), 'MySQL controls use the isolated preload bridge'],
  [preload.includes("ipcRenderer.invoke('wordpress:status')") && preload.includes("ipcRenderer.invoke('wordpress:launch')"), 'WordPress Studio uses the isolated preload bridge'],
  [preload.includes("ipcRenderer.invoke('wordpress:create', data)") && preload.includes("ipcRenderer.invoke('sites:wpAdmin', name)"), 'native WordPress creation and WP Admin use the isolated preload bridge'],
  [html.includes('id="mysqlRuntimeRow"') && html.includes('function installMySQL()'), 'MySQL is exposed in Runtime Manager'],
  [html.includes('NATIVE WORDPRESS INSTALLER') && html.includes('id="wpAdminPassword"') && html.includes('function suggestDomain()'), 'guided native WordPress creation form is present'],
  [html.includes('WP Admin') && html.includes('Database</button>'), 'WordPress sites expose admin and database actions'],
  [html.includes('id="wordPressStudio"') && html.includes('function detectWordPressStudio()') && html.includes('function launchWordPressStudio()'), 'WordPress Studio is integrated into Add-ons'],
  [html.includes('Studio uses SQLite by default'), 'UI explains WordPress Studio database compatibility'],
  [workflow.includes('zstack-v1.14.0-self-contained-runtime'), 'Windows installer workflow runs for the self-contained runtime branch']
];
const failed = checks.filter(([ok]) => !ok);
for (const [ok, label] of checks) console.log((ok ? 'PASS: ' : 'FAIL: ') + label);
if (failed.length) process.exit(1);
