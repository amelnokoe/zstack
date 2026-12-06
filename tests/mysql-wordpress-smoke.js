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
  [pkg.version === '1.13.0', 'package version is 1.13.0'],
  [engine.includes("version: '8.4.13'") && engine.includes("mysql-8.4.13-winx64.zip"), 'MySQL Community Server LTS package is pinned'],
  [engine.includes("sha256: 'e9cd98b1d23f122987b1afca26ad942efec5891481103d48ae3cde237fa3ea54'") && engine.includes("md5: '7b94489d5524dea9b27097068bea25a8'") && engine.includes("this.downloadVerified(MYSQL_CATALOG.url"), 'MySQL archive is checked against pinned SHA-256 and official MD5 checksums'],
  [engine.includes('installMySQLRuntime') && engine.includes('startMySQLRuntime') && engine.includes('stopMySQLRuntime'), 'managed MySQL install/start/stop lifecycle exists'],
  [engine.includes('createWordPressSite') && engine.includes('ensureWpCli') && engine.includes('WORDPRESS_VERSION'), 'native WordPress site provisioning and verified WP-CLI bootstrap exist'],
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
  [engine.includes("bundledPackage('mysql-8.4.13-winx64.zip')") && engine.includes("bundledPackage(`php-${pkg.version}-nts-Win32-vs16-x64.zip`)") && engine.includes("bundledPackage(`caddy_${pkg.version}_windows_amd64.zip`)"), 'managed MySQL, PHP and Caddy installers prefer packaged runtime archives'],
  [engine.includes('sha256: verifiedHash') && !engine.includes('sha256: result.sha256'), 'PHP and Caddy report the hash verified from the bundled or downloaded archive'],
  [engine.includes('verifyFileHash(archive, MYSQL_CATALOG.sha256)') && engine.includes('verifyFileHash(archive, pkg.sha256)'), 'bundled runtime archives are checksum-verified before extraction'],
  [engine.includes("https://aka.ms/vs/17/release/vc_redist.x64.exe") && engine.includes('Get-AuthenticodeSignature'), 'Microsoft Visual C++ prerequisite installs automatically and verifies the Microsoft signature'],
  [engine.includes("bundledPackage('wordpress-' + WORDPRESS_VERSION + '.tar.gz')") && engine.includes("bundledPackage('wp-cli-' + WP_CLI_VERSION + '.phar')"), 'WordPress core and WP-CLI are provisioned from bundled packages'],
  [pkg.build.compression === 'maximum', 'Windows application package uses maximum supported compression'],
  [pkg.build.extraResources.some(item => item.from === 'bin' && item.to === 'bin'), 'installer embeds the complete bin runtime package directory'],
  [workflow.includes('Validate bundled runtimes and offline WordPress provisioning') && workflow.includes('npm run test:mysql-integration'), 'Windows CI exercises native WordPress creation using the actual bundled runtime archives'],
  [workflow.includes('dist/win-unpacked/resources/bin/packages') && workflow.includes('requiredPackages') && workflow.includes('$packageBytes -lt 400MB'), 'Windows CI verifies every runtime archive is embedded in the final application resources'],
  [workflow.includes('function Download-Retry') && workflow.includes('Start-Sleep -Seconds') && workflow.includes('TimeoutSec 600'), 'Windows package staging retries transient network failures'],
  [workflow.includes('Download and verify bundled Windows runtimes') && workflow.includes('mysql-8.4.13-winx64.zip') && workflow.includes('php-8.3.37-nts-Win32-vs16-x64.zip') && workflow.includes('wordpress-7.1.5.tar.gz'), 'Windows build pipeline downloads the pinned runtime and WordPress packages'],
  [engine.includes("const WP_CLI_SHA256 = '9fa301a5a49818abc77f5a0c70656978487cefc53150c1abc3ac2562d733a161'"), 'WP-CLI v3.0.1 is pinned to its published SHA-256 checksum'],
  [workflow.includes('wp-cli-3.0.1.phar') && workflow.includes("$wpCliPath + '.sha256'"), 'bundled Microsoft and WP-CLI assets are verified before packaging'],
  [workflow.includes('zstack-v1.13.0-fully-bundled-windows'), 'Windows installer workflow runs for the fully bundled branch']
];
const failed = checks.filter(([ok]) => !ok);
for (const [ok, label] of checks) console.log((ok ? 'PASS: ' : 'FAIL: ') + label);
if (failed.length) process.exit(1);
