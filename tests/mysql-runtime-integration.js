'use strict';
const Module = require('module');
process.env.ZSTACK_HTTP_PORT = '18080';
process.env.ZSTACK_HTTPS_PORT = '443';
process.env.ZSTACK_HTTP_ONLY = '1';
process.env.CADDY_SKIP_INSTALL_TRUST = '1';
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const execFileAsync = promisify(execFile);
const userData = path.join(os.tmpdir(), 'zstack-mysql-integration-userdata');
const workspace = path.join(os.tmpdir(), 'zstack-mysql-integration-workspace');
fs.rmSync(userData, { recursive: true, force: true });
fs.rmSync(workspace, { recursive: true, force: true });
process.env.ZSTACK_DATA_DIR = workspace;
const originalLoad = Module._load;
Module._load = function (request) {
  if (request === 'electron') return {
    app: { getPath: () => userData, isPackaged: false },
    shell: { openExternal: async () => {}, openPath: async () => '' },
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: value => Buffer.from('test-dpapi:' + value, 'utf8'),
      decryptString: value => value.toString('utf8').replace(/^test-dpapi:/, '')
    }
  };
  return originalLoad.apply(this, arguments);
};
const Engine = require('../src/engine');
(async () => {
  const engine = new Engine();
  let restoredEngine = null;
  try {
    if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('This integration test must run on Windows x64.');
    console.log('Installing the official MySQL Community Server package...');
    const installed = await engine.installMySQLRuntime(progress => {
      if (progress.phase === 'download' && progress.percent != null) console.log('MySQL download: ' + progress.percent + '%');
      if (progress.phase !== 'download') console.log(progress.message || progress.phase);
    });
    if (!installed.installed || !installed.initialized || !installed.running) throw new Error('Managed MySQL did not install, initialize and start successfully.');
    const status = engine.mysqlStatus();
    if (status.host !== '127.0.0.1' || status.port !== 3307) throw new Error('MySQL did not bind to its expected local-only address and port.');
    const secretPath = path.join(userData, 'mysql-root.enc');
    if (!fs.existsSync(secretPath)) throw new Error('Encrypted MySQL administrator credential was not persisted.');
    const encryptedSecret = fs.readFileSync(secretPath, 'utf8');
    if (encryptedSecret.includes(engine.mysqlSecret())) throw new Error('MySQL administrator credential appears in plaintext.');
    const credentials = await engine.createWordPressDatabase('zstack_ci');
    const client = path.join(userData, 'runtimes', 'mysql-8.4.13', 'bin', 'mysql.exe');
    const check = await execFileAsync(client, [
      '--no-defaults', '--protocol=tcp', '--host=127.0.0.1', '--port=3307',
      '--user=' + credentials.username, '--password=' + credentials.password, '--database=' + credentials.database, '--get-server-public-key',
      '--batch', '--skip-column-names', '--execute', 'SELECT DATABASE()'
    ], { windowsHide: true, timeout: 20000, maxBuffer: 1024 * 1024 });
    if (String(check.stdout).trim() !== 'zstack_ci') throw new Error('The dedicated WordPress database user could not connect to its database.');
    console.log('Provisioning a complete native WordPress site through ZStack…');
    const firstSite = await engine.createWordPressSite({
      name: 'zstack-ci-wordpress',
      php: '8.3',
      title: 'ZStack CI WordPress',
      adminUser: 'ciadmin',
      adminEmail: 'ci@example.test',
      adminPassword: 'ZStack-CI-Strong-Password-2026!'
    }, progress => { console.log('[WordPress ' + (progress.percent ?? '') + '%] ' + (progress.message || progress.phase)); });
    if (firstSite.type !== 'wordpress' || !firstSite.running || firstSite.dbType !== 'mysql') throw new Error('Native WordPress site was not installed and started.');
    const firstPath = path.join(workspace, 'sites', 'zstack-ci-wordpress');
    for (const required of ['wp-config.php', 'wp-load.php', 'wp-admin', 'wp-content']) if (!fs.existsSync(path.join(firstPath, required))) throw new Error('WordPress installation is missing ' + required + '.');
    const wpCli = path.join(userData, 'runtimes', 'wp-cli', 'wp-cli-3.0.1.phar');
    const php = path.join(userData, 'runtimes', 'php-8.3', 'php.exe');
    const wp = async (sitePath, args) => execFileAsync(php, [wpCli, ...args, '--path=' + sitePath, '--no-color'], { cwd: sitePath, windowsHide: true, timeout: 60000, maxBuffer: 2 * 1024 * 1024 });
    await wp(firstPath, ['core', 'is-installed']);
    const dbCheck = await wp(firstPath, ['option', 'get', 'siteurl']);
    if (String(dbCheck.stdout).trim() !== 'http://zstack-ci-wordpress.local:18080') throw new Error('WordPress database site URL is incorrect: ' + dbCheck.stdout);
    const requestLocal = (domain, requestPath) => new Promise((resolve, reject) => {
      const req = http.get({ hostname: '127.0.0.1', port: 18080, path: requestPath, headers: { Host: domain + ':18080' } }, response => { response.resume(); resolve(response.statusCode); });
      req.setTimeout(15000, () => req.destroy(new Error('Timed out requesting ' + requestPath)));
      req.on('error', reject);
    });
    const homeStatus = await requestLocal(firstSite.domain, '/');
    if (homeStatus !== 200) throw new Error('The local WordPress homepage did not respond successfully. HTTP ' + homeStatus);
    const adminStatus = await requestLocal(firstSite.domain, '/wp-admin/');
    if (![200, 302].includes(adminStatus)) throw new Error('WP Admin did not respond successfully. HTTP ' + adminStatus);
    console.log('PASS: Caddy serves the WordPress homepage and WP Admin over local HTTP in the unprivileged CI test mode.');
    console.log('Creating a second independent WordPress site…');
    const secondSite = await engine.createWordPressSite({
      name: 'zstack-ci-wordpress-two',
      php: '8.3',
      title: 'ZStack CI WordPress Two',
      adminUser: 'ciadmin',
      adminEmail: 'ci2@example.test',
      adminPassword: 'ZStack-CI-Strong-Password-2026!'
    });
    if (firstSite.phpPort === secondSite.phpPort || firstSite.dbName === secondSite.dbName) throw new Error('Multiple WordPress sites shared a PHP port or database.');
    const secondPath = path.join(workspace, 'sites', 'zstack-ci-wordpress-two');
    await wp(secondPath, ['core', 'is-installed']);
    const secondDbUrl = await wp(secondPath, ['option', 'get', 'siteurl']);
    if (String(secondDbUrl.stdout).trim() !== 'http://zstack-ci-wordpress-two.local:18080') throw new Error('Second WordPress site URL is incorrect: ' + secondDbUrl.stdout);
    const secondHomeStatus = await requestLocal(secondSite.domain, '/');
    if (secondHomeStatus !== 200) throw new Error('The second local WordPress homepage did not respond successfully. HTTP ' + secondHomeStatus);
    const secondAdminStatus = await requestLocal(secondSite.domain, '/wp-admin/');
    if (![200, 302].includes(secondAdminStatus)) throw new Error('Second WP Admin did not respond successfully. HTTP ' + secondAdminStatus);
    console.log('PASS: two WordPress sites serve independent homepage and admin routes with distinct database URLs.');
    await engine.stopSite('zstack-ci-wordpress');
    if (engine.listSites().find(site => site.name === 'zstack-ci-wordpress').running) throw new Error('WordPress site did not stop.');
    await engine.startSite('zstack-ci-wordpress', { openBrowser: false });
    if (!engine.listSites().find(site => site.name === 'zstack-ci-wordpress').running) throw new Error('WordPress site did not restart.');
    await engine.stopAll();
    console.log('Testing last-session restore…');
    restoredEngine = new Engine();
    await restoredEngine.restoreLastSession();
    const restored = restoredEngine.listSites();
    if (!restored.find(site => site.name === 'zstack-ci-wordpress')?.running || !restored.find(site => site.name === 'zstack-ci-wordpress-two')?.running) throw new Error('Previously running WordPress sites were not restored after an application restart.');
    await restoredEngine.stopSite('zstack-ci-wordpress');
    await restoredEngine.stopSite('zstack-ci-wordpress-two');
    await restoredEngine.stopAll();
    if (restoredEngine.mysqlStatus().running) throw new Error('Managed MySQL did not stop cleanly.');
    console.log('PASS: verified MySQL install and credentials; native WordPress download/config/install; WordPress DB connectivity; two independent sites; start/stop; persistent site registry and last-session restore; graceful service shutdown.');
  } finally {
    try { if (restoredEngine) await restoredEngine.stopAll(); } catch (error) { console.log('Restored engine cleanup warning: ' + error.message); }
    try { await engine.stopAll(); } catch (error) { console.log('Engine cleanup warning: ' + error.message); }
    Module._load = originalLoad;
    fs.rmSync(userData, { recursive: true, force: true });
    fs.rmSync(workspace, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
